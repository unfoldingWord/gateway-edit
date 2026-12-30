/**
 * What the lexicon popup shows for a word, from its lexicon entry (plans/improve-lexicon-popup.md).
 */

export const MAX_OTHER_SENSES = 5

const toArray = value => (Array.isArray(value) ? value : [value]).filter(Boolean)

const joinText = values => [...new Set(toArray(values))].join(', ')

/** 'UBS Dictionary of Biblical Hebrew v0.9.4' => 'UBS Dictionary of Biblical Hebrew' */
const removeVersion = source => source?.replace(/\s+v\d[\d.]*$/, '') || ''

/** definition of a basic entry, or '' if it only repeats the short gloss ('nativity, birth' and 'nativity, birth.') */
const getBasicText = ({ brief, long }) => (long?.replace(/\.$/, '') === brief?.replace(/\.$/, '') ? '' : long || '')

/**
 * gets a verse the way lexicon entries refer to it
 * @param {object} reference - verse can be a number, a span such as `2-3`, or `front` (such as the title of a psalm)
 * @return {string[]} such as ['gen 1:2'], with one for each verse of a span
 */
export function getLexiconReferences({ bookId, chapter, verse } = {}) {
  if (!bookId || !chapter || !verse) {
    return []
  }

  const getReference = verse_ => `${bookId.toLowerCase()} ${chapter}:${verse_}`
  const [, first, last] = String(verse).match(/^(\d+)-(\d+)$/) || []

  if (!first) {
    return [getReference(verse)]
  }
  const count = Math.max(Number(last) - Number(first) + 1, 0)
  return Array.from({ length: count }, (_, i) => getReference(Number(first) + i))
}

/**
 * splits the Reference of a TSV row
 * @param {string} reference - such as `3:14`, `3:14-15` or `front:intro`
 * @return {{chapter: string, verse: string}|{}} empty if it isn't in one chapter, or is a list of verses
 */
export function parseRowReference(reference) {
  const [, chapter, verse] = String(reference || '').match(/^(\w+):(\d+(?:-\d+)?|front|intro)$/) || []
  return chapter ? { chapter, verse } : {}
}

/**
 * gets what to show for a word: its details, the sense that the lexicon lists for the verse, and its other senses.
 *
 * Some Strong's numbers cover several words. The others are in `otherEntries`, and if the verse is listed for one of
 * those, the details are of that word.
 * @param {object} entry - lexicon entry as it is in the lexicon repo (not changed by addBriefToLongGloss)
 * @param {object} reference - { bookId, chapter, verse } of the word
 * @return {null|{
 *   lemma: string,
 *   partOfSpeech: string,
 *   brief: string,
 *   text: string,
 *   verseSense: null|{ glosses: string, topic: string, definition: string },
 *   otherSenses: { glosses: string, topic: string, lemma: string }[],
 *   hiddenSensesCount: number,
 *   source: string,
 * }} null if there is no entry. Text that the entry doesn't have is ''.
 *   - text: the definition of a basic entry, which has no senses; '' if it only repeats brief
 *   - verseSense: null if the verse is not listed for any sense, or is listed for several
 *   - otherSenses: at most MAX_OTHER_SENSES; lemma is '' unless the sense is of another word than the details
 *   - hiddenSensesCount: how many more senses there are
 */
export function getLexiconPopupData(entry, reference) {
  if (!entry) {
    return null
  }

  const otherEntries = toArray(entry.otherEntries).map(item => ({ source: entry.otherEntriesSource || entry.source, ...item }))
  const senses = [entry, ...otherEntries].flatMap(word => toArray(word.senses).map(sense => ({ word, sense })))
  const verseReferences = getLexiconReferences(reference)
  const verseSenses = senses.filter(({ sense }) => (
    toArray(sense.references).some(item => verseReferences.includes(item))
  ))
  const verseSense = verseSenses.length === 1 ? verseSenses[0] : null
  const shownWord = verseSense?.word || entry

  // the senses of the word shown come before those of the other words
  const isShownWord = ({ word }) => word === shownWord
  const remainingSenses = senses.filter(item => item !== verseSense)
  const otherSenses = [
    ...remainingSenses.filter(isShownWord),
    ...remainingSenses.filter(item => !isShownWord(item)),
  ]

  const getSense = ({ sense }) => ({
    glosses: joinText(sense.glosses) || sense.definition || '',
    topic: joinText(sense.domains),
  })

  return {
    lemma: shownWord.lemma || '',
    partOfSpeech: joinText(verseSense?.sense.partOfSpeech) || joinText(shownWord.partOfSpeech),
    brief: shownWord.brief || '',
    text: toArray(shownWord.senses).length ? '' : getBasicText(shownWord),
    verseSense: verseSense && {
      ...getSense(verseSense),
      definition: joinText(verseSense.sense.glosses) ? verseSense.sense.definition || '' : '', // not shown twice
    },
    otherSenses: otherSenses.slice(0, MAX_OTHER_SENSES).map(item => ({
      ...getSense(item),
      lemma: isShownWord(item) ? '' : item.word.lemma || '',
    })),
    hiddenSensesCount: Math.max(otherSenses.length - MAX_OTHER_SENSES, 0),
    source: removeVersion(shownWord.source),
  }
}
