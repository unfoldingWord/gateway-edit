import {
  GL_QUOTE_HISTORY_VERSION,
  GlQuoteHistory,
  MAX_SAVED_SELECTIONS,
  getGlQuoteHistoryName,
  makeTwlQuotePairs,
  parseTsv,
} from '../glQuoteHistory'
import { getAlignedGlQuote } from '../glQuoteSuggester'

const w = (text, strong, lemma, occurrence = 1, occurrences = 1) => ({
  type: 'word', tag: 'w', text, strong, lemma, morph: '', occurrence: String(occurrence), occurrences: String(occurrences),
})
const sp = { type: 'text', text: ' ' }
const zaln = (orig, children) => ({
  tag: 'zaln', type: 'milestone', content: orig.text, strong: orig.strong, lemma: orig.lemma, morph: '',
  occurrence: orig.occurrence, occurrences: orig.occurrences, children,
})
const gl = text => ({ type: 'word', tag: 'w', text, occurrence: '1', occurrences: '1' })

const PAUL = w('Παῦλος', 'G39720', 'Παῦλος')
const SERVANT = w('δοῦλος', 'G14010', 'δοῦλος')
const GOD = w('Θεοῦ', 'G23160', 'θεός')
const orig = [PAUL, sp, SERVANT, sp, GOD]
// Paul, a servant of God
const literal = [zaln(PAUL, [gl('Paul')]), sp, zaln(SERVANT, [gl('a'), sp, gl('servant')]), sp, zaln(GOD, [gl('of'), sp, gl('God')])]

function memoryStorage() {
  const data = new Map()
  return {
    data,
    getItem: async key => (data.has(key) ? JSON.parse(JSON.stringify(data.get(key))) : null),
    setItem: async (key, value) => { data.set(key, JSON.parse(JSON.stringify(value))) },
    removeItem: async key => { data.delete(key) },
  }
}

describe('getAlignedGlQuote', () => {
  it('gives the GL words aligned to the original words, with & for gaps', () => {
    expect(getAlignedGlQuote([{ text: 'δοῦλος', occurrence: 1 }], literal)).toEqual('a servant')
    expect(getAlignedGlQuote([{ text: 'Παῦλος', occurrence: 1 }, { text: 'Θεοῦ', occurrence: 1 }], literal))
      .toEqual('Paul & of God')
    expect(getAlignedGlQuote([{ text: 'λόγος', occurrence: 1 }], literal)).toEqual('')
    expect(getAlignedGlQuote([{ text: 'δοῦλος', occurrence: 1 }], null)).toEqual('')
  })
})

describe('parseTsv', () => {
  it('reads rows by column name', () => {
    expect(parseTsv('Reference\tID\tOrigWords\n1:1\tab12\tδοῦλος\n\n')).toEqual([{ Reference: '1:1', ID: 'ab12', OrigWords: 'δοῦλος' }])
    expect(parseTsv('')).toEqual([])
  })
})

describe('makeTwlQuotePairs', () => {
  it('pairs each row\'s aligned GL text with its original words', () => {
    const rows = [
      { Reference: '1:1', OrigWords: 'δοῦλος Θεοῦ', Occurrence: '1' },
      { Reference: '1:1', OrigWords: 'λόγος', Occurrence: '1' }, // not in the verse
      { Reference: 'front:intro', OrigWords: '', Occurrence: '0' },
      { Reference: '1:2', OrigWords: 'Παῦλος', Occurrence: '1' }, // verse not loaded
    ]
    const pairs = makeTwlQuotePairs(rows, ref => (ref === '1:1' ? orig : null), ref => (ref === '1:1' ? literal : null))
    expect(pairs).toEqual([{
      glQuote: 'a servant of God',
      tokens: [
        { text: 'δοῦλος', strong: 'G14010', lemma: 'δοῦλος', morph: '', occurrence: 1 },
        { text: 'Θεοῦ', strong: 'G23160', lemma: 'θεός', morph: '', occurrence: 1 },
      ],
    }])
  })
})

describe('GlQuoteHistory', () => {
  const name = getGlQuoteHistoryName('user1', 'unfoldingWord', 'en', true)

  it('names the history by user, GL and testament', () => {
    expect(name).toEqual('glQuoteHistory_user1_unfoldingWord/en_NT')
    expect(getGlQuoteHistoryName('user1', 'unfoldingWord', 'en', false)).toEqual('glQuoteHistory_user1_unfoldingWord/en_OT')
  })

  it('saves pairs per book and replaces a book whose tWL file changed', async () => {
    const storage = memoryStorage()
    const history = new GlQuoteHistory(storage, name)
    await history.load()
    expect(history.needsUpdate('tit', 'sha1')).toBe(true)
    await history.setBook('tit', 'sha1', [{ glQuote: 'a', tokens: [] }])
    await history.setBook('phm', 'sha2', [{ glQuote: 'b', tokens: [] }])
    expect(history.needsUpdate('tit', 'sha1')).toBe(false)
    await history.setBook('tit', 'sha3', [{ glQuote: 'c', tokens: [] }])

    const reloaded = new GlQuoteHistory(storage, name)
    await reloaded.load()
    expect(reloaded.bookIds().sort()).toEqual(['phm', 'tit'])
    expect(reloaded.needsUpdate('tit', 'sha3')).toBe(false)
    expect((await reloaded.getBookPairs()).map(p => p.glQuote).sort()).toEqual(['b', 'c'])
  })

  it('keeps the user\'s selections, up to a limit', async () => {
    const storage = memoryStorage()
    const history = new GlQuoteHistory(storage, name)
    await history.load()
    await history.addSelection(' servant ', [{ text: 'δοῦλος', strong: 'G14010', lemma: 'δοῦλος', morph: '', occurrence: 1, extra: 1 }])
    const [saved] = await history.getSelections()
    expect(saved.glQuote).toEqual('servant')
    expect(saved.tokens[0]).not.toHaveProperty('extra')
    storage.data.set(history.selectionsKey(), Array(MAX_SAVED_SELECTIONS).fill({ glQuote: 'x', tokens: [] }))
    await history.addSelection('y', [])
    const selections = await history.getSelections()
    expect(selections).toHaveLength(MAX_SAVED_SELECTIONS)
    expect(selections[selections.length - 1].glQuote).toEqual('y')
  })

  it('drops saved data of another version, and can be cleared', async () => {
    const storage = memoryStorage()
    const history = new GlQuoteHistory(storage, name)
    await history.load()
    await history.setBook('tit', 'sha1', [])
    storage.data.set(history.indexKey(), { version: GL_QUOTE_HISTORY_VERSION + 1, books: { tit: { sha: 'sha1' } } })
    const reloaded = new GlQuoteHistory(storage, name)
    await reloaded.load()
    expect(reloaded.bookIds()).toEqual([])
    expect(storage.data.size).toEqual(0)

    await reloaded.setBook('tit', 'sha1', [])
    await reloaded.addSelection('a', [])
    await reloaded.clear()
    expect(storage.data.size).toEqual(0)
  })
})
