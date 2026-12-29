import fs from 'fs'
import path from 'path'
import {
  countRowIds, getRowArticle, getRowProblems, parseSupportReference,
} from '../rowValidation'
import { verseObjectsToSegments } from '../origQuoteHelpers'
import translations from '../../common/translation.json'

const toVerse = text => text.split(' ').map(word => ({ type: 'word', text: word }))
const segments = verseObjectsToSegments(toVerse('Παῦλος δοῦλος Θεοῦ καὶ δοῦλος'))
const tn = {
  Reference: '1:1', ID: 'abcd', Tags: '', SupportReference: 'rc://*/ta/man/translate/figs-metaphor', Quote: 'δοῦλος Θεοῦ', Occurrence: '1', Note: 'A note',
}
const twl = {
  Reference: '1:1', ID: 'abcd', Tags: 'keyterm', OrigWords: 'Θεοῦ', Occurrence: '1', TWLink: 'rc://*/tw/dict/bible/kt/god',
}

const keysOf = (row, resourceId, options) => getRowProblems(row, { resourceId, segments, ...options }).map(({ key, params = {} }) => {
  const text = translations[key]
  expect(text).toBeTruthy()
  const placeholders = [...text.matchAll(/{{(\w+)}}/g)].map(match => match[1])
  placeholders.forEach(name => expect(params[name]).toBeDefined())
  return key
})
const tnKeys = (changes, options) => keysOf({ ...tn, ...changes }, 'tn', options)
const twlKeys = (changes, options) => keysOf({ ...twl, ...changes }, 'twl', options)

describe('getRowProblems for tN', () => {
  it('finds none in good rows', () => {
    expect(tnKeys()).toEqual([])
    expect(tnKeys({ SupportReference: '' })).toEqual([])
    expect(tnKeys({ Quote: 'δοῦλος', Occurrence: '-1' })).toEqual([])
    expect(tnKeys({ Quote: '', Occurrence: '0' })).toEqual([])
    expect(tnKeys({
      Reference: '1:intro', Quote: '', Occurrence: '0', SupportReference: '',
    }, { segments: [] })).toEqual([])
  })

  it('checks a range against all its verses', () => {
    const range = { Reference: '1:1-2', Quote: 'Θεοῦ κατὰ' }
    const bothVerses = verseObjectsToSegments(toVerse('Παῦλος Θεοῦ κατὰ πίστιν'))
    expect(tnKeys(range, { segments: bothVerses })).toEqual([])
    expect(tnKeys(range)).toEqual(['check.quote_not_in_verse'])
  })

  it('finds bad quotes, notes and support references', () => {
    expect(tnKeys({ Quote: 'Κυρίου' })).toEqual(['check.quote_not_in_verse'])
    expect(tnKeys({ Occurrence: '2' })).toEqual(['check.occurrence_too_high_one'])
    expect(tnKeys({ Note: ' ' })).toEqual(['check.note_required'])
    expect(tnKeys({ Note: undefined })).toEqual(['check.note_required'])
    expect(tnKeys({ SupportReference: 'figs-metaphor' })).toEqual(['check.support_reference_format'])
  })

  it('does not report a quote while the verse is not loaded', () => {
    expect(tnKeys({ Quote: 'Κυρίου' }, { segments: [] })).toEqual([])
  })

  it('reports an old note with an English quote once', () => {
    expect(tnKeys({ Quote: 'General Information:', Occurrence: '0' })).toEqual(['check.tn_quote_not_original'])
    expect(tnKeys({ Quote: 'the servant', Occurrence: '1' })).toEqual(['check.tn_quote_not_original'])
  })

  it('skips rows in older formats', () => {
    expect(getRowProblems({ Chapter: '1', Verse: '1', OccurrenceNote: '' }, { resourceId: 'tn' })).toEqual([])
  })
})

describe('getRowProblems for tWL', () => {
  it('finds none in good rows, or in "other" links with tags', () => {
    expect(twlKeys()).toEqual([])
    expect(twlKeys({ TWLink: 'rc://*/tw/dict/bible/other/servant' })).toEqual([])
  })

  it('finds bad links, tags and words', () => {
    expect(twlKeys({ TWLink: '', Tags: '' })).toEqual(['check.twlink_required'])
    expect(twlKeys({ TWLink: 'kt/god', Tags: '' })).toEqual(['check.twlink_format'])
    expect(twlKeys({ Tags: '' })).toEqual(['check.tags_expected'])
    expect(twlKeys({ OrigWords: 'Κυρίου' })).toEqual(['check.quote_not_in_verse'])
    expect(twlKeys({ Occurrence: '3', OrigWords: 'δοῦλος' })).toEqual(['check.occurrence_too_high_many'])
  })
})

describe('read forms (Qere) in footnotes', () => {
  const footnote = content => ({ tag: 'f', type: 'footnote', content })
  const verse = (label) => verseObjectsToSegments([
    ...toVerse('וּלְנָעֳמִי מידע'), footnote(`+ \\ft ${label} \\+w מוֹדַע|lemma="יָדַע" strong="H4129"\\+w*`), ...toVerse('לְאִישָׁהּ'),
  ])
  const quote = 'וּלְנָעֳמִי מוֹדַע לְאִישָׁהּ'

  it('says when the words match the read form', () => {
    expect(tnKeys({ Quote: quote }, { segments: verse('Q') })).toEqual(['check.quote_read_form'])
    expect(tnKeys({ Quote: 'וּלְנָעֳמִי & מוֹדַע' }, { segments: verse('Q') })).toEqual(['check.quote_read_form'])
    expect(twlKeys({ OrigWords: 'מוֹדַע' }, { segments: verse('Q') })).toEqual(['check.quote_read_form'])
  })

  it('accepts the written form, and ignores other footnotes', () => {
    expect(twlKeys({ OrigWords: 'מידע' }, { segments: verse('Q') })).toEqual([])
    expect(twlKeys({ OrigWords: 'מוֹדַע' }, { segments: verse('Or perhaps') })).toEqual(['check.quote_not_in_verse'])
  })
})

describe('row IDs', () => {
  const range = { ...tn, ID: 'rnge', Reference: '1:1-2' }
  const other = { ...tn, ID: 'othr', Reference: '1:2' }
  const tsvs = { 1: { 1: [tn, range], 2: [range, other] } }

  it('counts a row of several verses once', () => {
    const counts = countRowIds(tsvs, 1, 1, [tn, range])
    expect([...counts]).toEqual([['abcd', 1], ['rnge', 1], ['othr', 1]])
  })

  it('finds missing and duplicate IDs, with unsaved edits', () => {
    const edited = { ...tn, ID: 'othr' }
    const idCounts = countRowIds(tsvs, 1, 1, [edited, range])
    expect(keysOf(edited, 'tn', { idCounts })).toEqual(['check.id_duplicate'])
    expect(keysOf(range, 'tn', { idCounts })).toEqual([])
    expect(tnKeys({ ID: '' }, { idCounts })).toEqual(['check.id_required'])
  })

  it('clears a duplicate once its ID is changed', () => {
    const file = { 1: { 1: [tn], 2: [{ ...tn, Reference: '1:2' }] } }
    expect(countRowIds(file, 1, 1, [tn]).get('abcd')).toEqual(2)
    expect(countRowIds(file, 1, 1, [{ ...tn, ID: 'new1' }]).get('abcd')).toEqual(1)
  })

  it('ignores the last verse\'s rows while the next verse loads', () => {
    expect(countRowIds(tsvs, 1, 2, [tn, range]).get('abcd')).toEqual(1)
  })
})

describe('article links', () => {
  const config = { owner: 'org', languageId: 'es', ref: 'master' }

  it('parses a SupportReference', () => {
    expect(parseSupportReference(tn.SupportReference)).toEqual({
      status: 'valid', languageId: '*', article: 'translate/figs-metaphor', path: 'translate/figs-metaphor/01.md',
    })
    expect(parseSupportReference('').status).toEqual('empty')
  })

  it('gives the article of a row', () => {
    expect(getRowArticle(tn, 'tn', config)).toMatchObject({
      resourceId: 'ta', languageId: 'es', path: 'translate/figs-metaphor/01.md', missing: { key: 'check.support_reference_missing_ref', params: { repo: 'org/es_ta' } },
    })
    expect(getRowArticle({ TWLink: 'rc://en/tw/dict/bible/kt/god' }, 'twl', config)).toMatchObject({
      resourceId: 'tw', languageId: 'en', path: 'bible/kt/god.md', missing: { key: 'check.twlink_missing_ref' },
    })
    expect(getRowArticle({ SupportReference: '' }, 'tn', config)).toBeNull()
  })
})

describe('localization', () => {
  it('has every key used by ResourceCard', () => {
    const source = fs.readFileSync(path.join(__dirname, '../../components/ResourceCard.jsx'), 'utf8')
    const keys = [...source.matchAll(/['"`]((?:validation|card)\.[a-z_]+)(\$\{)?/g)]
    expect(keys.length).toBeGreaterThan(10)
    keys.forEach(([, key, isPrefix]) => {
      const names = isPrefix ? [`${key}one`, `${key}many`] : [key]
      names.forEach(name => expect([name, !!translations[name]]).toEqual([name, true]))
    })
  })

  it('has every key used by ScriptureCard in single-scripture-rcl', () => {
    const keys = [
      'alignment.valid', 'alignment.invalid',
      'card.markdown', 'card.minimize', 'card.preview', 'card.save', 'card.saved',
      'check.alignment_not_in_verse', 'check.alignment_read_form', 'check.alignment_occurrence_one', 'check.alignment_occurrence_many',
      'validation.aligner_title', 'validation.aligner_description', 'validation.aligner_open', 'validation.cancel',
      'validation.removed_title', 'validation.removed_description', 'validation.removed_alignment',
      'validation.close', 'validation.problems_one', 'validation.problems_many', 'validation.problems_title',
    ]
    expect(keys.filter(key => !translations[key])).toEqual([])
  })
})
