// Saved history for GL quote suggestions (plans/gl-quote-suggestions.md): the translationWords List
// selections (GL quote -> original words) of every book opened, and the user's own choices.
// Kept per user, GL and testament. Each book is saved under its own key with the SHA of its tWL file,
// so an unchanged book isn't counted again and a changed one replaces its old pairs.
import { getAlignedGlQuote, toSourceToken } from './glQuoteSuggester'
import { getWords, quoteToSelection, verseObjectsToSegments } from './origQuoteHelpers'

/** bump when the saved format, or the way pairs are made, changes: saved data of another version is dropped */
export const GL_QUOTE_HISTORY_VERSION = 1
/** most selections kept; the oldest are dropped */
export const MAX_SAVED_SELECTIONS = 2000

/**
 * name of the history for a user, GL and testament
 * @param {string} username
 * @param {string} owner
 * @param {string} languageId
 * @param {boolean} isNewTestament
 * @return {string}
 */
export function getGlQuoteHistoryName(username, owner, languageId, isNewTestament) {
  return `glQuoteHistory_${username}_${owner}/${languageId}_${isNewTestament ? 'NT' : 'OT'}`
}

/** only what the suggester needs of an original word, to keep the saved data small */
const compactToken = ({ text, strong, lemma, morph, occurrence }) => ({ text, strong, lemma, morph, occurrence })

/**
 * parse a TSV file into rows (objects by column name)
 * @param {string} tsv
 * @return {object[]}
 */
export function parseTsv(tsv) {
  const lines = (tsv || '').split(/\r?\n/).filter(line => line.trim())
  if (!lines.length) {
    return []
  }
  const columns = lines[0].split('\t')
  return lines.slice(1).map(line => {
    const values = line.split('\t')
    return Object.fromEntries(columns.map((column, i) => [column, values[i] ?? '']))
  })
}

/**
 * GL quote -> original words pairs from translationWords List rows: the GL quote is the literal-bible
 * text aligned to the row's OrigWords. Rows whose OrigWords isn't in the verse, or isn't aligned, are skipped.
 * @param {object[]} rows - with Reference, OrigWords, Occurrence
 * @param {function} getOrigVerseObjects - (reference) => original-language verseObjects, or null
 * @param {function} getLiteralVerseObjects - (reference) => literal-bible verseObjects, or null
 * @return {{ glQuote: string, tokens: object[] }[]}
 */
export function makeTwlQuotePairs(rows, getOrigVerseObjects, getLiteralVerseObjects) {
  const pairs = []
  const segmentsByRef = new Map()
  for (const row of rows || []) {
    const reference = row?.Reference
    if (!reference || !row.OrigWords || !/^\d+:\d+$/.test(reference)) {
      continue // only single verses: the alignment of a verse range isn't followed
    }
    if (!segmentsByRef.has(reference)) {
      segmentsByRef.set(reference, verseObjectsToSegments(getOrigVerseObjects(reference)))
    }
    const segments = segmentsByRef.get(reference)
    const { selection, matched } = quoteToSelection(row.OrigWords, row.Occurrence, segments)
    if (!matched || !selection.length) {
      continue
    }
    const words = getWords(segments)
    const tokens = selection.map(index => toSourceToken(words[index].wordObject || {}, words[index].text))
    const glQuote = getAlignedGlQuote(tokens, getLiteralVerseObjects(reference))
    if (glQuote) {
      pairs.push({ glQuote, tokens: tokens.map(compactToken) })
    }
  }
  return pairs
}

export class GlQuoteHistory {
  /**
   * @param {object} storage - getItem/setItem/removeItem returning promises (localforage)
   * @param {string} name - from getGlQuoteHistoryName
   */
  constructor(storage, name) {
    this.storage = storage
    this.name = name
    this.index = { version: GL_QUOTE_HISTORY_VERSION, books: {} }
  }

  indexKey() {
    return `${this.name}_index`
  }

  bookKey(bookId) {
    return `${this.name}_book_${bookId}`
  }

  selectionsKey() {
    return `${this.name}_selections`
  }

  /** reads the saved index; data of another version is removed */
  async load() {
    const saved = await this.storage.getItem(this.indexKey())
    if (saved && saved.version !== GL_QUOTE_HISTORY_VERSION) {
      for (const bookId of Object.keys(saved.books || {})) {
        // eslint-disable-next-line no-await-in-loop
        await this.storage.removeItem(this.bookKey(bookId))
      }
      await this.storage.removeItem(this.selectionsKey())
      await this.storage.removeItem(this.indexKey())
    }
    this.index = (saved?.version === GL_QUOTE_HISTORY_VERSION)
      ? saved
      : { version: GL_QUOTE_HISTORY_VERSION, books: {} }
    return this.index
  }

  /** true unless the book's tWL pairs were saved from the file with this SHA */
  needsUpdate(bookId, sha) {
    return !sha || this.index.books[bookId]?.sha !== sha
  }

  /** saves (or replaces) a book's tWL pairs */
  async setBook(bookId, sha, pairs) {
    await this.storage.setItem(this.bookKey(bookId), pairs)
    this.index = {
      ...this.index,
      books: { ...this.index.books, [bookId]: { sha, count: pairs.length, savedAt: new Date().toISOString() } },
    }
    await this.storage.setItem(this.indexKey(), this.index)
  }

  /** ids of the saved books */
  bookIds() {
    return Object.keys(this.index.books || {})
  }

  /** the saved tWL pairs of every book */
  async getBookPairs() {
    const all = []
    for (const bookId of this.bookIds()) {
      // eslint-disable-next-line no-await-in-loop
      const pairs = await this.storage.getItem(this.bookKey(bookId))
      Array.isArray(pairs) && all.push(...pairs)
    }
    return all
  }

  /** the user's own saved selections */
  async getSelections() {
    const selections = await this.storage.getItem(this.selectionsKey())
    return Array.isArray(selections) ? selections : []
  }

  /**
   * saves a selection the user made for a GL quote
   * @param {string} glQuote
   * @param {object[]} tokens - original words
   * @return {Promise<object>} the saved pair
   */
  async addSelection(glQuote, tokens) {
    const pair = { glQuote: glQuote.trim(), tokens: tokens.map(compactToken), savedAt: new Date().toISOString() }
    const selections = [...await this.getSelections(), pair].slice(-MAX_SAVED_SELECTIONS)
    await this.storage.setItem(this.selectionsKey(), selections)
    return pair
  }

  /** removes everything saved under this name */
  async clear() {
    for (const bookId of this.bookIds()) {
      // eslint-disable-next-line no-await-in-loop
      await this.storage.removeItem(this.bookKey(bookId))
    }
    await this.storage.removeItem(this.selectionsKey())
    await this.storage.removeItem(this.indexKey())
    this.index = { version: GL_QUOTE_HISTORY_VERSION, books: {} }
  }
}
