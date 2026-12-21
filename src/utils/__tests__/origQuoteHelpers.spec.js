import {
  MAQAF,
  addWordRange,
  checkOrigQuote,
  checkTnQuote,
  getQuoteParts,
  getWords,
  joinVerseObjects,
  normalizeString,
  quoteToSelection,
  selectionToQuote,
  selectionToRuns,
  toggleWord,
  verseObjectsToSegments,
} from '../origQuoteHelpers'
import translations from '../../common/translation.json'

/**
 * render check messages ({ key, params }) to English, as translate() would;
 * throws if a key is missing from translation.json
 */
function render(check) {
  return (check.messages || []).map(({ key, params = {} }) => {
    if (!translations[key]) {
      throw new Error(`missing translation for ${key}`)
    }
    return Object.entries(params)
      .reduce((text, [name, value]) => text.split(`{{${name}}}`).join(String(value)), translations[key])
  }).join('; ')
}


// 1 John 1:1 (UGNT)
const GREEK = 'ὃ ἦν ἀπ’ ἀρχῆς, ὃ ἀκηκόαμεν, ὃ ἑωράκαμεν τοῖς ὀφθαλμοῖς ἡμῶν, ὃ ἐθεασάμεθα, καὶ αἱ χεῖρες ἡμῶν ἐψηλάφησαν, περὶ τοῦ λόγου τῆς ζωῆς—'
// Ruth 1:2 (UHB): word joiners (U+2060), maqaf joins, a paseq, and וְשֵׁם three times with different accents
const HEBREW = 'וְ⁠שֵׁ֣ם הָ⁠אִ֣ישׁ אֱֽלִימֶ֡לֶךְ וְ⁠שֵׁם֩ אִשְׁתּ֨⁠וֹ נָעֳמִ֜י וְ⁠שֵׁ֥ם שְׁנֵֽי־בָנָ֣י⁠ו׀ מַחְל֤וֹן וְ⁠כִלְיוֹן֙ אֶפְרָתִ֔ים מִ⁠בֵּ֥ית לֶ֖חֶם יְהוּדָ֑ה וַ⁠יָּבֹ֥אוּ שְׂדֵי־מוֹאָ֖ב וַ⁠יִּֽהְיוּ־שָֽׁם׃'

const WORD_REGEX = /[\p{L}\p{M}\u2060’]+/gu

/** build verseObjects like usfm-js does: word objects with text objects between them */
function toVerseObjects(text) {
  const verseObjects = []
  let last = 0
  for (const match of text.matchAll(WORD_REGEX)) {
    if (match.index > last) {
      verseObjects.push({ type: 'text', text: text.slice(last, match.index) })
    }
    verseObjects.push({ type: 'word', tag: 'w', text: match[0] })
    last = match.index + match[0].length
  }
  if (last < text.length) {
    verseObjects.push({ type: 'text', text: text.slice(last) })
  }
  return verseObjects
}

const wordsOf = (text) => [...text.matchAll(WORD_REGEX)].map(match => match[0])

const greekWords = wordsOf(GREEK)
const greekSegments = verseObjectsToSegments(toVerseObjects(GREEK))

const hebrewWords = wordsOf(HEBREW)
const hebrewVerseObjects = (() => {
  // wrap מִבֵּית לֶחֶם in a milestone, as \k-s does in the UHB
  const verseObjects = toVerseObjects(HEBREW)
  const start = verseObjects.findIndex(vo => vo.text === hebrewWords[12])
  const children = verseObjects.splice(start, 3, null) // word, space, word
  verseObjects[start] = { type: 'milestone', tag: 'k', children }
  return verseObjects
})()
const hebrewSegments = verseObjectsToSegments(hebrewVerseObjects)

describe('verseObjectsToSegments', () => {
  it('numbers the Greek words in order and keeps the text between them', () => {
    const words = getWords(greekSegments)
    expect(words.map(word => word.text)).toEqual(greekWords)
    expect(words.map(word => word.wordIndex)).toEqual(greekWords.map((_, i) => i))
    expect(greekSegments.map(segment => segment.text).join('')).toEqual(GREEK)
  })

  it('keeps each word\'s verseObject (for the lexicon tooltip), including words inside milestones', () => {
    const wordObject = { type: 'word', text: 'λόγου', strong: 'G30560', lemma: 'λόγος' }
    const segments = verseObjectsToSegments([
      { type: 'milestone', tag: 'zaln', children: [wordObject] },
    ])
    expect(getWords(segments)[0].wordObject).toBe(wordObject)
    getWords(hebrewSegments).forEach(word => expect(word.wordObject?.type).toEqual('word'))
  })

  it('flattens milestones and keeps Hebrew words with a word joiner as one word', () => {
    const words = getWords(hebrewSegments)
    expect(words.map(word => word.text)).toEqual(hebrewWords)
    expect(words[0].tokens).toHaveLength(1) // וְ⁠שֵׁ֣ם
    expect(hebrewSegments.map(segment => segment.text).join('')).toEqual(HEBREW)
  })

  it('skips footnotes and keeps adjacent words apart', () => {
    const segments = verseObjectsToSegments([
      { type: 'word', text: 'λόγου' },
      { type: 'footnote', content: 'a note' },
      { type: 'word', text: 'τῆς' },
    ])
    expect(segments.map(segment => segment.text).join('')).toEqual('λόγου τῆς')
  })

  it('handles missing verseObjects', () => {
    expect(verseObjectsToSegments(undefined)).toEqual([])
    expect(verseObjectsToSegments(null)).toEqual([])
    expect(verseObjectsToSegments([{ type: 'milestone', children: null }])).toEqual([])
  })
})

describe('joinVerseObjects', () => {
  it('joins verses with a space between them', () => {
    const joined = joinVerseObjects([toVerseObjects('ὃ ἦν'), toVerseObjects('ἀπ’ ἀρχῆς')])
    const words = getWords(verseObjectsToSegments(joined))
    expect(words.map(word => word.text)).toEqual(['ὃ', 'ἦν', 'ἀπ’', 'ἀρχῆς'])
  })
})

describe('selectionToQuote', () => {
  const quote = (selection, segments = greekSegments) => selectionToQuote(selection, segments)

  it('gives one word with occurrence 1', () => {
    expect(quote([5])).toEqual({ OrigWords: 'ἀκηκόαμεν', Occurrence: '1' })
  })

  it('counts the occurrence of a repeated word', () => {
    expect(quote([0])).toEqual({ OrigWords: 'ὃ', Occurrence: '1' })
    expect(quote([6])).toEqual({ OrigWords: 'ὃ', Occurrence: '3' })
    expect(quote([11])).toEqual({ OrigWords: 'ὃ', Occurrence: '4' })
    expect(quote([16])).toEqual({ OrigWords: 'ἡμῶν', Occurrence: '2' })
  })

  it('joins a phrase with spaces and drops punctuation between its words', () => {
    expect(quote([19, 20, 21, 22])).toEqual({ OrigWords: 'τοῦ λόγου τῆς ζωῆς', Occurrence: '1' })
    expect(quote([3, 4])).toEqual({ OrigWords: 'ἀρχῆς ὃ', Occurrence: '1' })
  })

  it('joins gaps with " & " and uses the occurrence of the first part', () => {
    expect(quote([6, 7, 10])).toEqual({ OrigWords: 'ὃ ἑωράκαμεν & ἡμῶν', Occurrence: '1' })
    expect(quote([11, 16])).toEqual({ OrigWords: 'ὃ & ἡμῶν', Occurrence: '4' })
  })

  it('does not depend on the order or duplicates of the selection', () => {
    expect(quote([10, 7, 6, 7])).toEqual(quote([6, 7, 10]))
  })

  it('gives an empty quote and the default occurrence for no selection', () => {
    expect(quote([])).toEqual({ OrigWords: '', Occurrence: '1' })
  })

  it('ignores word indexes that are not in the verse', () => {
    expect(quote([99])).toEqual({ OrigWords: '', Occurrence: '1' })
  })

  it('keeps a maqaf between Hebrew words', () => {
    expect(quote([16, 17], hebrewSegments)).toEqual({
      OrigWords: `${hebrewWords[16]}${MAQAF}${hebrewWords[17]}`,
      Occurrence: '1',
    })
  })

  it('joins Hebrew words inside a milestone with a space', () => {
    expect(quote([12, 13], hebrewSegments).OrigWords).toEqual(`${hebrewWords[12]} ${hebrewWords[13]}`)
  })

  it('does not count Hebrew words with different accents as the same word', () => {
    expect(quote([3], hebrewSegments)).toEqual({ OrigWords: hebrewWords[3], Occurrence: '1' })
    expect(quote([6], hebrewSegments)).toEqual({ OrigWords: hebrewWords[6], Occurrence: '1' })
  })
})

describe('quoteToSelection', () => {
  const select = (origWords, occurrence = '1', segments = greekSegments) =>
    quoteToSelection(origWords, occurrence, segments)

  it('finds one word', () => {
    expect(select('ἀκηκόαμεν')).toEqual({ selection: [5], matched: true })
  })

  it('finds a repeated word at its occurrence', () => {
    expect(select('ὃ', '3')).toEqual({ selection: [6], matched: true })
    expect(select('ὃ', 4)).toEqual({ selection: [11], matched: true })
  })

  it('finds every occurrence for -1', () => {
    expect(select('ὃ', '-1')).toEqual({ selection: [0, 4, 6, 11], matched: true })
  })

  it('finds a phrase', () => {
    expect(select('τοῦ λόγου τῆς ζωῆς')).toEqual({ selection: [19, 20, 21, 22], matched: true })
  })

  it('finds gapped parts in order after the first', () => {
    expect(select('ὃ ἑωράκαμεν & ἡμῶν')).toEqual({ selection: [6, 7, 10], matched: true })
    expect(select('ὃ & ἡμῶν', '4')).toEqual({ selection: [11, 16], matched: true })
  })

  it('treats an ellipsis like "&"', () => {
    expect(select('ὃ ἑωράκαμεν … ἡμῶν')).toEqual(select('ὃ ἑωράκαμεν & ἡμῶν'))
  })

  it('ignores punctuation, extra spaces and Unicode normalization form', () => {
    expect(select('ἀπ ἀρχῆς')).toEqual({ selection: [2, 3], matched: true })
    expect(select('  τοῦ   λόγου, ')).toEqual({ selection: [19, 20], matched: true })
    expect(select('ζωῆς'.normalize('NFD'))).toEqual({ selection: [22], matched: true })
    expect(select('ζωῆς'.normalize('NFC'))).toEqual({ selection: [22], matched: true })
  })

  it('reports text that is not in the verse, such as a partly typed word', () => {
    expect(select('λόγ')).toEqual({ selection: [], matched: false })
    expect(select('ὃ', '5')).toEqual({ selection: [], matched: false })
    expect(select('ἡμῶν & ἀρχῆς')).toEqual({ selection: [], matched: false }) // wrong order
  })

  it('reports an occurrence that is not a valid number', () => {
    expect(select('ὃ', '0')).toEqual({ selection: [], matched: false })
    expect(select('ὃ', 'x')).toEqual({ selection: [], matched: false })
    expect(select('ὃ', '-2')).toEqual({ selection: [], matched: false })
  })

  it('treats an empty occurrence as 1, as on a new row', () => {
    expect(select('ὃ', '')).toEqual({ selection: [0], matched: true })
    expect(select('ὃ', undefined)).toEqual({ selection: [0], matched: true })
  })

  it('treats an empty quote as matched with nothing selected', () => {
    expect(select('')).toEqual({ selection: [], matched: true })
    expect(select(undefined)).toEqual({ selection: [], matched: true })
  })

  it('ignores an empty part while the user is typing', () => {
    expect(select('τοῦ λόγου &')).toEqual({ selection: [19, 20], matched: true })
  })

  it('finds Hebrew words joined by a maqaf or by a space', () => {
    const joined = `${hebrewWords[16]}${MAQAF}${hebrewWords[17]}`
    const spaced = `${hebrewWords[16]} ${hebrewWords[17]}`
    expect(select(joined, '1', hebrewSegments)).toEqual({ selection: [16, 17], matched: true })
    expect(select(spaced, '1', hebrewSegments)).toEqual({ selection: [16, 17], matched: true })
  })

  it('finds Hebrew words inside a milestone', () => {
    expect(select(`${hebrewWords[12]} ${hebrewWords[13]}`, '1', hebrewSegments))
      .toEqual({ selection: [12, 13], matched: true })
  })
})

describe('round trip: selection → OrigWords/Occurrence → selection', () => {
  const cases = [
    ['Greek', greekSegments, [[5], [0], [4], [6], [11], [16], [10], [19, 20, 21, 22], [3, 4], [6, 7, 10], [11, 16], [0, 1, 2, 3]]],
    ['Hebrew', hebrewSegments, [[0], [3], [6], [7, 8], [12, 13], [16, 17], [18, 19], [0, 2, 19]]],
  ]

  cases.forEach(([language, segments, selections]) => {
    selections.forEach(selection => {
      it(`${language} ${JSON.stringify(selection)}`, () => {
        const { OrigWords, Occurrence } = selectionToQuote(selection, segments)
        expect(quoteToSelection(OrigWords, Occurrence, segments)).toEqual({ selection, matched: true })
      })
    })
  })

  it('cannot keep a later part when the same text comes earlier in the gap (a limit of the format)', () => {
    // ὃ (2nd) & ἡμῶν (2nd): "&" means the first ἡμῶν after ὃ, which is the 1st
    const { OrigWords, Occurrence } = selectionToQuote([4, 16], greekSegments)
    expect({ OrigWords, Occurrence }).toEqual({ OrigWords: 'ὃ & ἡμῶν', Occurrence: '2' })
    expect(quoteToSelection(OrigWords, Occurrence, greekSegments).selection).toEqual([4, 10])
  })
})

describe('selection editing', () => {
  it('groups a selection into runs of adjacent words', () => {
    expect(selectionToRuns([10, 6, 7])).toEqual([[6, 7], [10]])
    expect(selectionToRuns([])).toEqual([])
  })

  it('toggles a word', () => {
    expect(toggleWord([6, 10], 7)).toEqual([6, 7, 10])
    expect(toggleWord([6, 7, 10], 7)).toEqual([6, 10])
  })

  it('adds a range of words dragged in either direction', () => {
    expect(addWordRange([1], 5, 3)).toEqual([1, 3, 4, 5])
    expect(addWordRange([4], 3, 5)).toEqual([3, 4, 5])
  })
})

describe('normalizeString', () => {
  it('matches the normalization the scripture card uses to highlight quotes', () => {
    // eslint-disable-next-line global-require
    const { normalizeString: srrNormalizeString } = require('scripture-resources-rcl/dist/core/selections/selections')
    const samples = [GREEK, HEBREW, 'ἀπ’ ἀρχῆς,', `${hebrewWords[16]}${MAQAF}${hebrewWords[17]}`, '  τοῦ   λόγου ', '', 'ὃ & ἡμῶν']
    samples.forEach(sample => expect(normalizeString(sample)).toEqual(srrNormalizeString(sample)))
  })
})

describe('getQuoteParts', () => {
  it('splits on "&" and normalizes each part (to NFD, like the scripture card highlighting)', () => {
    const nfd = (text) => text.normalize('NFD')
    expect(getQuoteParts('ὃ ἑωράκαμεν & ἡμῶν,')).toEqual([[nfd('ὃ'), nfd('ἑωράκαμεν')], [nfd('ἡμῶν')]])
  })
})

describe('checkOrigQuote', () => {
  const ok = { status: 'ok' }

  it('accepts a quote that is in the verse at its occurrence', () => {
    expect(checkOrigQuote('ἀκηκόαμεν', '1', greekSegments)).toEqual({ origWords: ok, occurrence: ok })
    expect(checkOrigQuote('ὃ', '4', greekSegments)).toEqual({ origWords: ok, occurrence: ok })
    expect(checkOrigQuote('ἀπ’ ἀρχῆς & ἀκηκόαμεν', '1', greekSegments)).toEqual({ origWords: ok, occurrence: ok })
    // the three וְשֵׁם have different accents, so each is occurrence 1 of its own form
    expect(checkOrigQuote(hebrewWords[6], '1', hebrewSegments)).toEqual({ origWords: ok, occurrence: ok })
    expect(checkOrigQuote(hebrewWords[6], '2', hebrewSegments).occurrence.status).toEqual('invalid')
  })

  it('requires both values', () => {
    expect(render(checkOrigQuote('', '1', greekSegments).origWords)).toEqual('OrigWords is required')
    expect(render(checkOrigQuote('ὃ', '', greekSegments).occurrence)).toEqual('Occurrence is required')
  })

  it('warns about extra spaces in OrigWords', () => {
    expect(render(checkOrigQuote(' ἀκηκόαμεν', '1', greekSegments).origWords)).toEqual('OrigWords has extra spaces')
    expect(render(checkOrigQuote('ἀπ’  ἀρχῆς', '1', greekSegments).origWords)).toEqual('OrigWords has extra spaces')
  })

  it('wants a whole number of 1 or more for Occurrence', () => {
    ['0', '-1', '1.5', 'one', '2a'].forEach(occurrence => {
      expect(render(checkOrigQuote('ὃ', occurrence, greekSegments).occurrence))
        .toEqual('Occurrence should be a whole number, 1 or more')
    })
    expect(checkOrigQuote('ὃ', 2, greekSegments).occurrence).toEqual(ok)
  })

  it('warns when OrigWords or a part of it is not in the verse', () => {
    expect(render(checkOrigQuote('λόγος', '1', greekSegments).origWords)).toEqual('OrigWords is not in this verse')
    expect(render(checkOrigQuote('ἀκηκόαμεν & λόγος', '1', greekSegments).origWords))
      .toEqual('A part of OrigWords is not in this verse')
  })

  it('warns when the occurrence is more than the verse has', () => {
    expect(render(checkOrigQuote('ὃ', '5', greekSegments).occurrence))
      .toEqual('This verse has only 4 occurrences of OrigWords')
    expect(render(checkOrigQuote('ἀκηκόαμεν', '2', greekSegments).occurrence))
      .toEqual('This verse has only 1 occurrence of OrigWords')
  })

  it('names the first part when a gapped quote has too few occurrences', () => {
    expect(render(checkOrigQuote('ἀκηκόαμεν & ἀρχῆς', '2', greekSegments).occurrence))
      .toEqual('This verse has only 1 occurrence of the first part of OrigWords')
    expect(render(checkOrigQuote('ὃ & ἀρχῆς', '5', greekSegments).occurrence))
      .toEqual('This verse has only 4 occurrences of the first part of OrigWords')
  })

  it('uses the given column name in the messages, e.g. Quote for tN', () => {
    expect(render(checkOrigQuote('', '1', greekSegments, 'Quote').origWords)).toEqual('Quote is required')
    expect(render(checkOrigQuote('λόγος', '1', greekSegments, 'Quote').origWords)).toEqual('Quote is not in this verse')
  })

  it('warns when the parts of a gapped quote are out of order', () => {
    expect(render(checkOrigQuote('ἀκηκόαμεν & ἀπ’ ἀρχῆς', '1', greekSegments).origWords))
      .toEqual('The parts of OrigWords are not in this order in the verse')
  })

  it('checks only the values when the verse is not loaded', () => {
    expect(checkOrigQuote('λόγος', '1', [])).toEqual({ origWords: { status: 'unknown' }, occurrence: ok })
    expect(checkOrigQuote('λόγος', '0', []).occurrence.status).toEqual('invalid')
  })
})

describe('checkTnQuote', () => {
  const ok = { status: 'ok' }

  it('accepts intro notes with no Quote and Occurrence 0', () => {
    expect(checkTnQuote('', '0', [], 'front:intro')).toEqual({ quote: ok, occurrence: ok })
    expect(checkTnQuote('', '0', [], '1:intro')).toEqual({ quote: ok, occurrence: ok })
  })

  it('warns about a Quote or a non-zero Occurrence on an intro note', () => {
    expect(render(checkTnQuote('ὃ', '0', [], '1:intro').quote)).toEqual('Introduction notes have no Quote')
    expect(render(checkTnQuote('', '1', [], '1:intro').occurrence)).toEqual('Occurrence is 0 for introduction notes')
  })

  it('accepts a general verse note with no Quote and Occurrence 0', () => {
    expect(checkTnQuote('', '0', greekSegments, '1:1')).toEqual({ quote: ok, occurrence: ok })
    expect(render(checkTnQuote('', '1', greekSegments, '1:1').occurrence))
      .toEqual('Occurrence is 0 when there is no Quote (a note about the whole verse)')
  })

  it('checks a Quote against the verse like tWL, naming the Quote column', () => {
    expect(checkTnQuote('ἀκηκόαμεν', '1', greekSegments, '1:1')).toEqual({ quote: ok, occurrence: ok })
    expect(render(checkTnQuote('λόγος', '1', greekSegments, '1:1').quote)).toEqual('Quote is not in this verse')
    expect(render(checkTnQuote('ὃ', '5', greekSegments, '1:1').occurrence))
      .toEqual('This verse has only 4 occurrences of Quote')
  })

  it('accepts -1 for every occurrence when the Quote is in the verse', () => {
    expect(checkTnQuote('ὃ', '-1', greekSegments, '1:1')).toEqual({ quote: ok, occurrence: ok })
    expect(render(checkTnQuote('λόγος', '-1', greekSegments, '1:1').quote)).toEqual('Quote is not in this verse')
  })

  it('warns about Occurrence 0 with a Quote, and other bad numbers', () => {
    expect(render(checkTnQuote('ὃ', '0', greekSegments, '1:1').occurrence))
      .toEqual('Occurrence 0 is only for notes without a Quote; use 1 or more, or -1 for every occurrence')
    expect(render(checkTnQuote('ὃ', '-2', greekSegments, '1:1').occurrence))
      .toEqual('Occurrence should be a whole number, 1 or more, or -1 for every occurrence')
    expect(render(checkTnQuote('ὃ', '', greekSegments, '1:1').occurrence)).toEqual('Occurrence is required')
  })

  it('cannot check the Quote against the verse when it is not loaded', () => {
    expect(checkTnQuote('λόγος', '1', [], '1:1')).toEqual({ quote: { status: 'unknown' }, occurrence: ok })
  })
})
