/**
 * Helpers for selecting an original-language quote (the tWL `OrigWords` and
 * `Occurrence` columns) from the words of a verse.
 *
 * A selection is a sorted array of word indexes into the verse's words. Words
 * are compared after the same normalization that the scripture card uses to
 * highlight quotes (see normalizeString below), so that what
 * is selected here is what the scripture card highlights.
 */
import { tokenize } from 'string-punctuation-tokenizer'

/**
 * Normalize text the way the scripture card does when it highlights a quote
 * (normalizeString in scripture-resources-rcl, which uses the same tokenizer
 * and options): words only, Unicode-normalized, joined by single spaces.
 * @param {string} text
 * @return {string}
 */
export function normalizeString(text) {
  return tokenize({
    text: text || '', includePunctuation: false, normalize: true,
  }).join(' ')
}

export const MAQAF = '\u05BE'
export const DEFAULT_OCCURRENCE = '1'
const GAP_SEPARATOR = ' & '
const ORIGINAL_LANGUAGE_LETTER = /[\u0370-\u03FF\u1F00-\u1FFF\u0590-\u05FF\uFB1D-\uFB4F]/ // Greek or Hebrew

/**
 * The Hebrew Bible (UHB) has the written form (Ketiv) of a word in the text, and the form that is read aloud
 * (Qere) in a footnote after it: `\f + \ft Q \+w <word>|...\+w*\f*`
 * @param {object} footnote - verseObject
 * @return {string[]} normalized tokens of the read form, empty if it is another kind of footnote
 */
function getReadFormTokens(footnote) {
  const content = footnote.content || ''
  if (!/\\ft Q\s/.test(content)) {
    return []
  }
  const words = [...content.matchAll(/\\\+?w ([^|\\]+)/g)].map(match => match[1])
  return words.flatMap(word => normalizeString(word).split(' ')).filter(Boolean)
}

/**
 * Turn a verse's verseObjects into display segments. Word segments carry
 * their index in the verse and their normalized tokens; text segments hold the
 * spaces and punctuation between words. Milestones are flattened and
 * footnotes are skipped, but a word followed by a footnote with its read form
 * (Qere) has the read form's tokens in readFormTokens.
 * @param {object[]} verseObjects
 * @return {object[]} segments: {type: 'word', text, tokens, wordIndex} | {type: 'text', text}
 */
export function verseObjectsToSegments(verseObjects) {
  const segments = []
  let wordIndex = 0

  const addText = (text) => {
    if (!text) {
      return
    }
    const last = segments[segments.length - 1]
    if (last?.type === 'text') {
      last.text += text
    } else {
      segments.push({ type: 'text', text })
    }
  }

  const walk = (objects) => {
    if (!Array.isArray(objects)) {
      return // e.g. null when the verse isn't loaded
    }
    for (const verseObject of objects) {
      if (!verseObject) {
        continue
      }
      if (verseObject.type === 'word') {
        const text = verseObject.text || ''
        const normalized = normalizeString(text)
        if (!normalized) {
          addText(text)
          continue
        }
        if (segments[segments.length - 1]?.type === 'word') {
          addText(' ') // keep adjacent words apart
        }
        segments.push({
          type: 'word', text, tokens: normalized.split(' '), wordIndex: wordIndex++, wordObject: verseObject,
        })
      } else if (verseObject.type === 'footnote') {
        const readFormTokens = getReadFormTokens(verseObject)
        const writtenWord = getWords(segments).pop()
        if (readFormTokens.length && writtenWord) {
          writtenWord.readFormTokens = readFormTokens
        }
      } else {
        if (verseObject.type === 'text') {
          addText(verseObject.text)
        }
        if (verseObject.children) {
          walk(verseObject.children)
        }
      }
    }
  }

  walk(verseObjects)
  return segments
}

/**
 * Join the verseObjects of several verses (for a verse span) into one list.
 * @param {object[][]} verseObjectsList
 * @return {object[]}
 */
export function joinVerseObjects(verseObjectsList = []) {
  const joined = []
  verseObjectsList.filter(Boolean).forEach((verseObjects, index) => {
    if (index > 0) {
      joined.push({ type: 'text', text: ' ' })
    }
    joined.push(...verseObjects)
  })
  return joined
}

/**
 * @param {object[]} segments
 * @return {object[]} word segments only, in verse order (array index === wordIndex)
 */
export function getWords(segments) {
  return segments.filter(segment => segment.type === 'word')
}

/**
 * Flatten the words into normalized tokens, each pointing back to its word.
 * @param {object[]} words
 * @return {{token: string, wordIndex: number}[]}
 */
function getTokens(words) {
  return words.flatMap(word => word.tokens.map(token => ({ token, wordIndex: word.wordIndex })))
}

/**
 * Find where a token sequence occurs in the verse tokens.
 * @param {{token: string}[]} verseTokens
 * @param {string[]} quoteTokens
 * @param {number} from - token position to start searching at
 * @return {number[]} start positions of each match
 */
function findTokenMatches(verseTokens, quoteTokens, from = 0) {
  const matches = []
  if (!quoteTokens.length) {
    return matches
  }
  for (let start = from; start + quoteTokens.length <= verseTokens.length; start++) {
    const isMatch = quoteTokens.every((token, i) => verseTokens[start + i].token === token)
    if (isMatch) {
      matches.push(start)
    }
  }
  return matches
}

/**
 * Sort a selection and remove duplicates.
 * @param {number[]} selection
 * @return {number[]}
 */
export function normalizeSelection(selection = []) {
  return [...new Set(selection)].sort((a, b) => a - b)
}

/**
 * Group a selection into runs of adjacent words.
 * @param {number[]} selection
 * @return {number[][]}
 */
export function selectionToRuns(selection) {
  const runs = []
  normalizeSelection(selection).forEach(wordIndex => {
    const run = runs[runs.length - 1]
    if (run && run[run.length - 1] === wordIndex - 1) {
      run.push(wordIndex)
    } else {
      runs.push([wordIndex])
    }
  })
  return runs
}

/**
 * Get the text between two adjacent words, reduced to the separator used in
 * a quote: a maqaf if there is one, otherwise a space.
 */
function getSeparator(segments, leftWordIndex) {
  const position = segments.findIndex(segment => segment.type === 'word' && segment.wordIndex === leftWordIndex)
  let between = ''
  for (let i = position + 1; i < segments.length && segments[i].type !== 'word'; i++) {
    between += segments[i].text
  }
  return between.includes(MAQAF) ? MAQAF : ' '
}

/**
 * Convert a selection of words into the tWL `OrigWords` and `Occurrence`
 * values. Runs of adjacent words are joined as they appear in the verse
 * (keeping a maqaf), and gaps between runs become " & ". The occurrence is
 * that of the first run.
 * @param {number[]} selection - word indexes
 * @param {object[]} segments - from verseObjectsToSegments
 * @return {{OrigWords: string, Occurrence: string}}
 */
export function selectionToQuote(selection, segments) {
  const words = getWords(segments)
  const runs = selectionToRuns(selection).filter(run => run.every(wordIndex => words[wordIndex]))

  if (!runs.length) {
    return { OrigWords: '', Occurrence: DEFAULT_OCCURRENCE }
  }

  const runTexts = runs.map(run => run.map((wordIndex, i) => {
    const separator = i < run.length - 1 ? getSeparator(segments, wordIndex) : ''
    return words[wordIndex].text + separator
  }).join(''))

  // occurrence of the first run: count its matches up to where it starts
  const verseTokens = getTokens(words)
  const firstRun = runs[0]
  const firstRunTokens = firstRun.flatMap(wordIndex => words[wordIndex].tokens)
  const firstRunStart = verseTokens.findIndex(token => token.wordIndex === firstRun[0])
  const occurrence = findTokenMatches(verseTokens, firstRunTokens)
    .filter(start => start <= firstRunStart).length

  return {
    OrigWords: runTexts.join(GAP_SEPARATOR),
    Occurrence: String(occurrence || 1),
  }
}

/**
 * Split an `OrigWords` value into the normalized tokens of each part. Parts
 * are separated by "&" (an ellipsis counts as "&"); empty parts, such as
 * while the user is still typing, are ignored.
 * @param {string} origWords
 * @return {string[][]}
 */
export function getQuoteParts(origWords = '') {
  return origWords
    .replace(/( ?(…|\.\.\.) ?)+/g, ' & ')
    .split('&')
    .map(part => normalizeString(part))
    .filter(Boolean)
    .map(part => part.split(' '))
}

/**
 * Convert the tWL `OrigWords` and `Occurrence` values into a selection of
 * words. The first part is found at its occurrence, and each later part at its
 * first match after the part before it. An occurrence of -1 selects every
 * occurrence of a quote without gaps.
 * @param {string} origWords
 * @param {string|number} occurrence
 * @param {object[]} segments - from verseObjectsToSegments
 * @return {{selection: number[], matched: boolean}} matched is false if the
 *   quote is not in the verse; an empty quote counts as matched
 */
export function quoteToSelection(origWords, occurrence, segments) {
  const parts = getQuoteParts(origWords)
  if (!parts.length) {
    return { selection: [], matched: true }
  }

  const notFound = { selection: [], matched: false }
  // a new row may have no occurrence yet, so treat an empty one as the default
  const isEmptyOccurrence = occurrence === undefined || occurrence === null || String(occurrence).trim() === ''
  const occurrenceNumber = isEmptyOccurrence ? 1 : parseInt(occurrence, 10)
  if (!Number.isInteger(occurrenceNumber) || occurrenceNumber === 0 || occurrenceNumber < -1) {
    return notFound
  }

  const verseTokens = getTokens(getWords(segments))
  const wordsInRange = (start, length) =>
    verseTokens.slice(start, start + length).map(token => token.wordIndex)

  const [firstPart, ...otherParts] = parts
  const firstMatches = findTokenMatches(verseTokens, firstPart)

  if (occurrenceNumber === -1 && !otherParts.length) {
    if (!firstMatches.length) {
      return notFound
    }
    const selection = firstMatches.flatMap(start => wordsInRange(start, firstPart.length))
    return { selection: normalizeSelection(selection), matched: true }
  }

  const firstStart = firstMatches[occurrenceNumber === -1 ? 0 : occurrenceNumber - 1]
  if (firstStart === undefined) {
    return notFound
  }

  const selection = wordsInRange(firstStart, firstPart.length)
  let next = firstStart + firstPart.length

  for (const part of otherParts) {
    const [start] = findTokenMatches(verseTokens, part, next)
    if (start === undefined) {
      return notFound
    }
    selection.push(...wordsInRange(start, part.length))
    next = start + part.length
  }

  return { selection: normalizeSelection(selection), matched: true }
}

/**
 * Add or remove one word.
 * @param {number[]} selection
 * @param {number} wordIndex
 * @return {number[]}
 */
export function toggleWord(selection, wordIndex) {
  return selection.includes(wordIndex)
    ? selection.filter(index => index !== wordIndex)
    : normalizeSelection([...selection, wordIndex])
}

/**
 * Add every word from one index to another (for a mouse drag), in either order.
 * @param {number[]} selection
 * @param {number} fromWordIndex
 * @param {number} toWordIndex
 * @return {number[]}
 */
export function addWordRange(selection, fromWordIndex, toWordIndex) {
  const start = Math.min(fromWordIndex, toWordIndex)
  const end = Math.max(fromWordIndex, toWordIndex)
  const range = Array.from({ length: end - start + 1 }, (_, i) => start + i)
  return normalizeSelection([...selection, ...range])
}

/**
 * Check the OrigWords and Occurrence of a tWL row against the original-language
 * verse. Without the verse (segments empty) only the values themselves are checked.
 * Each result is { status: 'ok'|'invalid'|'unknown', messages? }, where messages
 * are { key, params } for translate() (see CheckMessage in twLinkHelpers).
 * @param {string} origWords
 * @param {string|number} occurrence
 * @param {object[]} segments - from verseObjectsToSegments, or [] if the verse isn't loaded
 * @param {string} [column='OrigWords'] - name of the quote column, used in the messages
 * @return {{ origWords: object, occurrence: object }}
 */
export function checkOrigQuote(origWords, occurrence, segments = [], column = 'OrigWords') {
  const invalid = (key, params) => ({ status: 'invalid', messages: [{ key, params: { column, ...params } }] })
  const ok = { status: 'ok' }
  const result = { origWords: ok, occurrence: ok }
  const quote = origWords || ''
  const occurrenceText = String(occurrence ?? '').trim()

  if (!quote.trim()) {
    result.origWords = invalid('check.quote_required')
  } else if (quote !== quote.trim() || /\s{2,}/.test(quote)) {
    result.origWords = invalid('check.quote_extra_spaces')
  }

  const occurrenceNumber = Number(occurrenceText)
  const isValidOccurrence = /^\d+$/.test(occurrenceText) && occurrenceNumber >= 1

  if (!occurrenceText) {
    result.occurrence = invalid('check.occurrence_required')
  } else if (!isValidOccurrence) {
    result.occurrence = invalid('check.occurrence_whole_number')
  }

  const parts = getQuoteParts(quote)
  const verseTokens = getTokens(getWords(segments))

  if (!parts.length || !verseTokens.length) {
    if (parts.length && result.origWords === ok) {
      result.origWords = { status: 'unknown' } // the verse isn't loaded, so it can't be checked
    }
    return result
  }

  const missingPart = parts.find(part => !findTokenMatches(verseTokens, part).length)
  if (missingPart) {
    const readTokens = getTokens(getWords(segments).map(word => ({ ...word, tokens: word.readFormTokens || word.tokens })))
    const isInReadText = parts.every(part =>
      findTokenMatches(verseTokens, part).length || findTokenMatches(readTokens, part).length)
    if (isInReadText) {
      result.origWords = invalid('check.quote_read_form')
      return result
    }
    result.origWords = invalid(parts.length > 1 ? 'check.quote_part_not_in_verse' : 'check.quote_not_in_verse')
    return result
  }

  const firstMatchCount = findTokenMatches(verseTokens, parts[0]).length
  if (isValidOccurrence && occurrenceNumber > firstMatchCount) {
    const firstPart = parts.length > 1 ? '_first' : ''
    const count = firstMatchCount > 1 ? 'many' : 'one'
    result.occurrence = invalid(`check.occurrence_too_high${firstPart}_${count}`, { count: firstMatchCount })
    return result
  }

  if (isValidOccurrence && parts.length > 1 && !quoteToSelection(quote, occurrenceText, segments).matched) {
    result.origWords = invalid('check.quote_parts_order')
  }

  return result
}

/**
 * Check the Quote and Occurrence of a translationNotes (tN) row. tN differs from tWL:
 * - introductions (Reference `front:intro`, `1:intro`) and general notes have no
 *   Quote, and their Occurrence is 0
 * - Occurrence -1 means the note is about every occurrence of the Quote in the verse
 * - the Reference can be a range (`1:3-4`), so segments should cover all its verses
 * - in old notes the Quote is English text or a heading, with Occurrence 0; that is one problem, not two
 * Otherwise it is checked like tWL OrigWords (see checkOrigQuote).
 * @param {string} quote
 * @param {string|number} occurrence
 * @param {object[]} segments - the verse(s) of the Reference, from verseObjectsToSegments,
 *   or [] if not loaded
 * @param {string} [reference] - the row's Reference
 * @return {{ quote: object, occurrence: object }} each { status: 'ok'|'invalid'|'unknown', messages? }
 */
export function checkTnQuote(quote, occurrence, segments = [], reference = '') {
  const ok = { status: 'ok' }
  const invalid = (key) => ({ status: 'invalid', messages: [{ key, params: { column: 'Quote' } }] })
  const quoteText = quote || ''
  const occurrenceText = String(occurrence ?? '').trim()

  if (/intro/.test(reference || '')) {
    return {
      quote: quoteText.trim() ? invalid('check.tn_intro_quote') : ok,
      occurrence: occurrenceText === '0' ? ok : invalid('check.tn_intro_occurrence'),
    }
  }

  if (!quoteText.trim()) { // a general note about the verse
    return {
      quote: ok,
      occurrence: occurrenceText === '0' ? ok : invalid('check.tn_occurrence_without_quote'),
    }
  }

  if (!ORIGINAL_LANGUAGE_LETTER.test(quoteText)) {
    return { quote: invalid('check.tn_quote_not_original'), occurrence: ok }
  }

  if (occurrenceText === '0') {
    const { quote: quoteResult } = checkTnQuote(quote, '1', segments, reference)
    return { quote: quoteResult, occurrence: invalid('check.tn_occurrence_zero') }
  }

  if (occurrenceText === '-1') { // every occurrence: the Quote only has to be in the verse
    const { origWords } = checkOrigQuote(quote, '1', segments, 'Quote')
    return { quote: origWords, occurrence: ok }
  }

  const { origWords, occurrence: occurrenceResult } = checkOrigQuote(quote, occurrence, segments, 'Quote')
  const isBadNumber = occurrenceResult.messages?.[0]?.key === 'check.occurrence_whole_number'
  return {
    quote: origWords,
    occurrence: isBadNumber ? invalid('check.tn_occurrence_number') : occurrenceResult,
  }
}

/** Font for original-language text. Ezra has only the Hebrew characters (see globals.css), so Greek is shown in Noto Sans */
export const ORIG_FONT_FAMILY = 'Ezra, "Noto Sans"'

/**
 * Font size for original-language text; Hebrew needs to be larger for its vowel points and accents
 * @param {string} originalLanguageId - 'hbo' or 'el-x-koine'
 * @return {string}
 */
export function getOrigFontSize(originalLanguageId) {
  return originalLanguageId === 'hbo' ? '1.6rem' : '1.25rem'
}
