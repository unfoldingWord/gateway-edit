import fs from 'fs'
import path from 'path'
import { tsvDataActions } from 'uw-scripture-tsv'
import {
  countRowIds, getReplacementId, getRowArticle, getRowProblems, parseSupportReference,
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

describe('getReplacementId', () => {
  const { updateTsvRow, tsvsObjectToFileString } = tsvDataActions
  const range = { ...tn, Reference: '1:1-2', ID: 'rang', _referenceRange: 'rang_1:1-2' }
  const makeTsvs = () => ({
    1: {
      1: [range, { ...tn, ID: 'ab23' }],
      2: [range, { ...tn, Reference: '1:2', ID: 'ab23' }, { ...tn, Reference: '1:2', ID: 'toolong' }],
    },
  })
  const getReplacement = (tsvs, verse, index) =>
    getReplacementId(tsvs[1][verse][index], countRowIds(tsvs, 1, verse, tsvs[1][verse]))
  const getId = (...args) => getReplacement(...args)?.id ?? null

  it('gives a duplicate ID a valid ID that no row uses', () => {
    const newId = getId(makeTsvs(), 1, 1)
    expect(newId).toMatch(/^[a-z][a-z0-9]{3}$/)
    expect(['ab23', 'rang']).not.toContain(newId)
  })

  it('makes a valid ID when the first ID of the book is malformed', () => {
    const rows = [{ ...tn, ID: 'toolong' }, { ...tn, ID: 'ab23' }, { ...tn, ID: 'ab23' }]
    expect(getId({ 1: { 1: rows } }, 1, 1)).toMatch(/^[a-z][a-z0-9]{3}$/)
  })

  it.each([
    ['ab23', 'edit_row.new_id_duplicate'],
    ['', 'edit_row.new_id_blank'],
    ['  ', 'edit_row.new_id_blank'],
    [undefined, 'edit_row.new_id_blank'],
    ['toolong', 'edit_row.new_id_invalid'],
    ['1abc', 'edit_row.new_id_invalid'],
    ['a-b1', 'edit_row.new_id_invalid'],
    ['ab1 ', 'edit_row.new_id_invalid'],
  ])('replaces the ID %p, says why, and the row can then be saved', (ID, key) => {
    const row = { ...tn, ID }
    const tsvs = { 1: { 1: [row, { ...tn, ID: 'ab23' }] } }
    const { id, message } = getReplacement(tsvs, 1, 0)
    expect(id).toMatch(/^[a-z][a-z0-9]{3}$/)
    expect(message.key).toBe(key)
    const placeholders = [...translations[key].matchAll(/{{(\w+)}}/g)].map(match => match[1])
    expect(placeholders).toContain('newId')
    placeholders.forEach(name => expect(message.params[name]).toBeTruthy())
    if (key !== 'edit_row.new_id_duplicate') { // the reason these rows need a new ID
      expect(() => updateTsvRow(tsvs, row, 1, 1, 0)).toThrow()
    }
    expect(updateTsvRow(tsvs, { ...row, ID: id }, 1, 1, 0)[1][1].map(({ ID }) => ID)).toEqual([id, 'ab23'])
  })

  it('keeps unique and verse-range IDs, and rows without an ID column', () => {
    expect(getId({ 1: { 1: [tn] } }, 1, 0)).toBeNull()
    expect(getId(makeTsvs(), 1, 0)).toBeNull()
    expect(getReplacementId({ Chapter: '1', Verse: '1' }, new Map())).toBeNull()
    expect(getReplacementId(undefined, new Map())).toBeNull()
  })

  it('changes only the edited row in the saved file, and then neither row is a duplicate', () => {
    const tsvs = makeTsvs()
    const newId = getId(tsvs, 1, 1)
    const saved = updateTsvRow(tsvs, { ...tsvs[1][1][1], ID: newId }, 1, 1, 1)
    expect(getId(saved, 1, 1)).toBeNull()
    expect(getId(saved, 2, 1)).toBeNull()
    const ids = tsvsObjectToFileString(saved).split('\n').slice(1).map(line => line.split('\t')[1])
    expect(ids).toEqual(['rang', newId, 'ab23', 'toolong'])
  })
})
