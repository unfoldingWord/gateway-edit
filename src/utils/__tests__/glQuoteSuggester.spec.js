import {
  GlQuoteSuggester,
  getVerseAlignments,
  glQuoteWords,
  groupLevelKeys,
} from '../glQuoteSuggester'
import { selectionToQuote, verseObjectsToSegments } from '../origQuoteHelpers'

// original-language words (UGNT style)
const w = (text, strong, lemma, occurrence = 1, occurrences = 1) => ({
  type: 'word', tag: 'w', text, strong, lemma, morph: '', occurrence: String(occurrence), occurrences: String(occurrences),
})
const sp = { type: 'text', text: ' ' }
// literal-bible words aligned to original words (ULT style)
const zaln = (orig, children) => ({
  tag: 'zaln', type: 'milestone', content: orig.text, strong: orig.strong, lemma: orig.lemma, morph: '',
  occurrence: orig.occurrence, occurrences: orig.occurrences, children,
})
const gl = (text, occurrence = 1, occurrences = 1) => ({
  type: 'word', tag: 'w', text, occurrence: String(occurrence), occurrences: String(occurrences),
})

// Titus 1:1 (start): Παῦλος, δοῦλος Θεοῦ, ἀπόστολος δὲ Ἰησοῦ Χριστοῦ
const PAUL = w('Παῦλος', 'G39720', 'Παῦλος')
const SERVANT = w('δοῦλος', 'G14010', 'δοῦλος')
const GOD = w('Θεοῦ', 'G23160', 'θεός')
const APOSTLE = w('ἀπόστολος', 'G06520', 'ἀπόστολος')
const AND = w('δὲ', 'G11610', 'δέ')
const JESUS = w('Ἰησοῦ', 'G24240', 'Ἰησοῦς')
const CHRIST = w('Χριστοῦ', 'G55470', 'χριστός')
const origVerse = [PAUL, sp, SERVANT, sp, GOD, sp, APOSTLE, sp, AND, sp, JESUS, sp, CHRIST]
const segments = verseObjectsToSegments(origVerse)

// Paul, a servant of God and an apostle of Jesus Christ
const literalVerse = [
  zaln(PAUL, [gl('Paul')]), { type: 'text', text: ', ' },
  zaln(SERVANT, [gl('a'), sp, gl('servant')]), sp,
  zaln(GOD, [gl('of', 1, 2), sp, gl('God')]), sp,
  zaln(AND, [gl('and')]), sp,
  zaln(APOSTLE, [gl('an'), sp, gl('apostle')]), sp,
  zaln(JESUS, [gl('of', 2, 2), sp, gl('Jesus')]), sp,
  zaln(CHRIST, [gl('Christ')]),
]

const quoteOf = (suggestion) => selectionToQuote(suggestion.selection, segments)

describe('glQuoteWords', () => {
  it('normalizes the words and drops gap markers', () => {
    expect(glQuoteWords('Paul, a Servant')).toEqual(['paul', 'a', 'servant'])
    expect(glQuoteWords('servant … God & Christ')).toEqual(['servant', 'god', 'christ'])
    expect(glQuoteWords('   ')).toEqual([])
  })
})

describe('groupLevelKeys', () => {
  it('keys a group at each level, like the aligner', () => {
    expect(groupLevelKeys([{ text: 'Θεοῦ', strong: 'G23160', lemma: 'θεός' }]))
      .toEqual(['0|G23160', '1|G23160', '2|θεός', '3|θεοῦ'])
    expect(groupLevelKeys([{ text: 'בְּ⁠רֵאשִׁ֖ית', strong: 'b:H7225', lemma: 'רֵאשִׁית' }])[1]).toEqual('1|H7225')
    expect(groupLevelKeys([SERVANT, GOD])[0]).toEqual('0|G14010+G23160')
  })
})

describe('getVerseAlignments', () => {
  it('reads the GL words and what each is aligned to', () => {
    const { target, alignments } = getVerseAlignments(literalVerse)
    expect(target.map(t => t.text)).toEqual(
      ['Paul', 'a', 'servant', 'of', 'God', 'and', 'an', 'apostle', 'of', 'Jesus', 'Christ'])
    const servant = alignments.find(a => a.source[0].text === 'δοῦλος')
    expect(servant.target).toEqual([1, 2])
    expect(servant.source[0]).toMatchObject({ strong: 'G14010', lemma: 'δοῦλος', occurrence: 1 })
  })

  it('joins nested milestones into one alignment of several original words', () => {
    const nested = [zaln(JESUS, [zaln(CHRIST, [gl('Christ'), sp, gl('Jesus')])])]
    const { alignments } = getVerseAlignments(nested)
    expect(alignments).toHaveLength(1)
    expect(alignments[0].source.map(s => s.text)).toEqual(['Ἰησοῦ', 'Χριστοῦ'])
    expect(alignments[0].target).toEqual([0, 1])
  })

  it('handles a verse without alignments', () => {
    expect(getVerseAlignments([gl('Paul')]).alignments).toEqual([])
    expect(getVerseAlignments(null)).toEqual({ target: [], alignments: [] })
  })
})

describe('GlQuoteSuggester', () => {
  it('suggests nothing for an empty quote or verse', () => {
    const suggester = new GlQuoteSuggester()
    suggester.addAlignedVerse(literalVerse)
    expect(suggester.suggest('', segments)).toEqual([])
    expect(suggester.suggest('God', [])).toEqual([])
  })

  it('takes the literal verse\'s own alignments first', () => {
    const suggester = new GlQuoteSuggester()
    const [top] = suggester.suggest('a servant of God', segments, literalVerse)
    expect(quoteOf(top)).toEqual({ OrigWords: 'δοῦλος Θεοῦ', Occurrence: '1' })
    expect(top.kinds).toContain('aligned')
    expect(top.confidence).toBeCloseTo(0.95)
  })

  it('suggests from phrases aligned elsewhere', () => {
    const suggester = new GlQuoteSuggester()
    suggester.addAlignedVerse(literalVerse)
    const [top] = suggester.suggest('a servant', segments)
    expect(quoteOf(top).OrigWords).toEqual('δοῦλος')
    expect(top.kinds).toContain('phrase')
  })

  it('builds a suggestion word by word for a phrase never seen whole', () => {
    const suggester = new GlQuoteSuggester()
    suggester.addAlignedVerse(literalVerse)
    const [top] = suggester.suggest('Jesus Christ', segments)
    expect(quoteOf(top).OrigWords).toEqual('Ἰησοῦ Χριστοῦ')
    expect(top.kinds).toContain('word')
  })

  it('uses quote pairs, e.g. from translationWords List rows, for phrases', () => {
    const suggester = new GlQuoteSuggester()
    suggester.addQuotePair('servant of God', [SERVANT, GOD].map(t => ({ ...t, occurrence: 1 })))
    const [top] = suggester.suggest('servant of God', segments)
    expect(quoteOf(top).OrigWords).toEqual('δοῦλος Θεοῦ')
  })

  it('uses the aligner\'s saved counts, inverted', () => {
    const lookup = {
      phraseCounts: new Map([['0|G23160', new Map([['god', 3], ['of god', 5]])]]),
      wordCounts: new Map([['0|G23160', new Map([['god', 8], ['of', 5]])], ['0|G14010+G23160', new Map([['x', 1]])]]),
    }
    const suggester = new GlQuoteSuggester()
    suggester.addLookupCounts(lookup)
    expect(quoteOf(suggester.suggest('of God', segments)[0]).OrigWords).toEqual('Θεοῦ')
    suggester.addLookupCounts(lookup, -1)
    expect(suggester.suggest('of God', segments)).toEqual([])
  })

  it('suggests each occurrence of a repeated word, and orders by confidence', () => {
    const repeated = verseObjectsToSegments([
      w('καὶ', 'G25320', 'καί', 1, 2), sp, PAUL, sp, w('καὶ', 'G25320', 'καί', 2, 2), sp, SERVANT,
    ])
    const suggester = new GlQuoteSuggester()
    suggester.addPair(['and'], [{ text: 'καὶ', strong: 'G25320', lemma: 'καί' }])
    const suggestions = suggester.suggest('and', repeated)
    expect(suggestions.map(s => selectionToQuote(s.selection, repeated)))
      .toEqual([{ OrigWords: 'καὶ', Occurrence: '1' }, { OrigWords: 'καὶ', Occurrence: '2' }])
    const confidences = suggester.suggest('and', repeated).map(s => s.confidence)
    expect([...confidences].sort((a, b) => b - a)).toEqual(confidences)
  })

  it('matches Hebrew by Strong\'s number without its prefix', () => {
    const hebrew = verseObjectsToSegments([w('בְּ⁠רֵאשִׁ֖ית', 'b:H7225', 'רֵאשִׁית'), sp, w('בָּרָ֣א', 'H1254', 'בָּרָא')])
    const suggester = new GlQuoteSuggester()
    suggester.addPair(['beginning'], [{ text: 'רֵאשִׁית', strong: 'H7225', lemma: 'רֵאשִׁית' }])
    expect(selectionToQuote(suggester.suggest('beginning', hebrew)[0].selection, hebrew).OrigWords).toEqual('בְּ⁠רֵאשִׁ֖ית')
  })
})
