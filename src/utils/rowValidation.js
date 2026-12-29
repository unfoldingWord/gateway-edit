/**
 * Validation of the translationNotes (tN) and translationWords List (tWL) rows shown on a card. These
 * are warnings only. Problems are { key, params } for translate() (see CheckMessage in twLinkHelpers).
 */
import { tsvRowUtils } from 'uw-scripture-tsv'
import { checkOrigQuote, checkTnQuote } from './origQuoteHelpers'
import { checkTags, parseTwLink } from './twLinkHelpers'

export const SUPPORT_REFERENCE_EXAMPLE = 'rc://*/ta/man/translate/figs-metaphor'

// rc://<language or *>/ta/man/<manual>/<article>
const SUPPORT_REFERENCE_PATTERN = /^rc:\/\/([^/\s]+)\/ta\/man\/([^/\s]+)\/([^/\s]+)$/

// real rows are often tagged this way, so only the add and edit dialogs mention it
const DIALOG_ONLY_CHECKS = ['check.tags_none_expected']

/**
 * Parse a tN SupportReference such as `rc://*\/ta/man/translate/figs-metaphor`. It is optional.
 * @param {string} supportReference
 * @return {{ status: 'empty'|'invalid'|'valid', messages?: object[], languageId?: string, article?: string, path?: string }}
 *   path is the article's file in the tA repo
 */
export function parseSupportReference(supportReference) {
  const link = (supportReference || '').trim()

  if (!link) {
    return { status: 'empty' }
  }

  const match = link.match(SUPPORT_REFERENCE_PATTERN)

  if (!match) {
    return {
      status: 'invalid',
      messages: [{ key: 'check.support_reference_format', params: { example: SUPPORT_REFERENCE_EXAMPLE } }],
    }
  }

  const [, languageId, manual, articleId] = match
  const article = `${manual}/${articleId}`
  return {
    status: 'valid', languageId, article, path: `${article}/01.md`,
  }
}

/**
 * Count how many rows of the book file use each ID. A row whose Reference covers several verses is listed
 * under each of them, but counts once.
 * @param {object} tsvs - rows of the file: tsvs[chapter][verse] is an array of rows
 * @param {string|number} chapter - the verse shown
 * @param {string|number} verse
 * @param {object[]} rows - the rows shown, which can have unsaved edits; they replace the verse's rows in tsvs
 * @return {Map<string, number>}
 */
export function countRowIds(tsvs, chapter, verse, rows) {
  const ids = new Map() // each distinct row of the file and its ID

  Object.values(tsvs || {}).forEach(verses =>
    Object.values(verses || {}).forEach(verseRows =>
      (verseRows || []).forEach(row => ids.set(row, row?.ID))))

  const fileRows = tsvs?.[chapter]?.[verse] || []

  if (fileRows.length === rows.length) {
    rows.forEach((row, index) => {
      if (fileRows[index]?.Reference === row.Reference) { // not the last verse's rows, while loading
        ids.set(fileRows[index], row.ID)
      }
    })
  }

  const counts = new Map()
  ids.forEach(id => counts.set(id, (counts.get(id) || 0) + 1))
  return counts
}

// the only IDs that uw-scripture-tsv accepts when a row is saved
const VALID_ID_PATTERN = /^[A-Za-z][A-Za-z0-9]{3}$/

/**
 * Get a new ID for a row that needs one: its ID is blank, isn't one that uw-scripture-tsv accepts (so the
 * row couldn't be saved), or is also used by another row of the book
 * @param {object} row
 * @param {Map<string, number>} idCounts - from countRowIds
 * @return {{ id: string, message: object }|null} an ID that no row uses, and { key, params } for translate()
 *   to tell the user why; null if the row's ID is fine
 */
export function getReplacementId(row, idCounts) {
  if (!row || !('ID' in row)) { // older TSV formats may not have IDs
    return null
  }

  const id = (row.ID || '').trim()
  let key = null

  if (!id) {
    key = 'edit_row.new_id_blank'
  } else if (!VALID_ID_PATTERN.test(row.ID)) {
    key = 'edit_row.new_id_invalid'
  } else if (idCounts?.get(row.ID) > 1) {
    key = 'edit_row.new_id_duplicate'
  }

  if (!key) {
    return null
  }

  // TRICKY - generateRandomUID makes the new ID as long as the first one, so leave out malformed IDs
  const usedIds = [...(idCounts?.keys() || [])].filter(usedId => VALID_ID_PATTERN.test(usedId))
  const newId = tsvRowUtils.generateRandomUID(usedIds)
  return { id: newId, message: { key, params: { id, newId } } }
}

/**
 * The tW or tA article a row links to
 * @param {object} row
 * @param {'tn'|'twl'} resourceId
 * @param {{ owner: string, languageId: string, ref?: string }} config - languageId is used for `*` links
 * @return {{ resourceId: string, languageId: string, path: string, missing: object }|null} missing is the
 *   problem to show if the article doesn't exist; null if there is no valid link
 */
export function getRowArticle(row, resourceId, { owner, languageId, ref }) {
  const isTwl = resourceId === 'twl'
  const link = isTwl ? parseTwLink(row.TWLink) : parseSupportReference(row.SupportReference)

  if (link.status !== 'valid') {
    return null
  }

  const articleResourceId = isTwl ? 'tw' : 'ta'
  const articleLanguageId = link.languageId === '*' ? languageId : link.languageId
  const article = isTwl ? `${link.category}/${link.article}` : link.article
  const repo = `${owner}/${articleLanguageId}_${articleResourceId}`
  const key = isTwl ? 'check.twlink_missing' : 'check.support_reference_missing'
  return {
    resourceId: articleResourceId,
    languageId: articleLanguageId,
    path: link.path,
    missing: {
      key: ref ? `${key}_ref` : key,
      params: {
        article, repo, ref,
      },
    },
  }
}

/**
 * Find the problems of a row, apart from whether the article it links to exists (see getRowArticle)
 * @param {object} row
 * @param {object} options
 * @param {'tn'|'twl'} options.resourceId
 * @param {object[]} [options.segments] - the original-language verse(s) of the row, from
 *   verseObjectsToSegments, or [] if not loaded
 * @param {Map<string, number>} [options.idCounts] - from countRowIds
 * @return {object[]} { key, params } for translate(); empty if the row is fine
 */
export function getRowProblems(row, { resourceId, segments = [], idCounts }) {
  if (!row || !('Reference' in row)) { // older TSV formats have other columns
    return []
  }

  const problems = []
  const addProblems = (...checks) => checks.forEach(({ messages }) => problems.push(...(messages || [])))
  const id = (row.ID || '').trim()

  if (resourceId === 'twl') {
    const link = parseTwLink(row.TWLink)
    const { origWords, occurrence } = checkOrigQuote(row.OrigWords, row.Occurrence, segments)

    if (link.status === 'empty') {
      problems.push({ key: 'check.twlink_required' })
    }
    addProblems(link, checkTags(row.Tags, row.TWLink), origWords, occurrence)
  } else {
    const { quote, occurrence } = checkTnQuote(row.Quote, row.Occurrence, segments, row.Reference)
    addProblems(parseSupportReference(row.SupportReference), quote, occurrence)

    if (!(row.Note || '').trim()) {
      problems.push({ key: 'check.note_required' })
    }
  }

  if (!id) {
    problems.push({ key: 'check.id_required' })
  } else if (idCounts?.get(row.ID) > 1) {
    problems.push({ key: 'check.id_duplicate', params: { id } })
  }

  return problems.filter(({ key }) => !DIALOG_ONLY_CHECKS.includes(key))
}
