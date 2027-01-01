/**
 * What the lexicon popup shows for a word, from its lexicon entry (plans/improve-lexicon-popup.md).
 */

export const MAX_OTHER_SENSES = 5

const toArray = value => (Array.isArray(value) ? value : [value]).filter(Boolean)

const joinText = values => [...new Set(toArray(values))].join(', ')

/** 'UBS Dictionary of Biblical Hebrew v0.9.4' => 'UBS Dictionary of Biblical Hebrew' */
const removeVersion = source => source?.replace(/\s+v\d[\d.]*$/, '') || ''

/**
 * gets the background articles that a sense links to
 * @param {string[]|undefined} links - such as ['realia:6.6'] in Greek, or ['Flora:5.1.5'] in Hebrew. Links to other works,
 *    such as 'SAHD@http://…', are left out.
 * @return {string[]} paths in the research repo, such as ['articles/realia-6.6.md']
 */
export function getArticlePaths(links) {
  const paths = toArray(links).map(link => {
    const [, work, number] = String(link).match(/^(fauna|flora|realia):(\d+(?:\.\d+)*)$/i) || []
    return work && `articles/${work.toLowerCase()}-${number}.md`
  })
  return [...new Set(paths.filter(Boolean))]
}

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
 *   verseSense: null|{ glosses: string, topic: string, definition: string, comment: string, articles: string[] },
 *   otherSenses: { glosses: string, topic: string, lemma: string }[],
 *   hiddenSensesCount: number,
 *   source: string,
 * }} null if there is no entry. Text that the entry doesn't have is ''.
 *   - text: the definition of a basic entry, which has no senses; '' if it only repeats brief
 *   - verseSense: null if the verse is not listed for any sense, or is listed for several. articles has the paths of its
 *     background articles in the research repo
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
      comment: toArray(verseSense.sense.comments).join('\n').trim(),
      articles: getArticlePaths(verseSense.sense.links),
    },
    otherSenses: otherSenses.slice(0, MAX_OTHER_SENSES).map(item => ({
      ...getSense(item),
      lemma: isShownWord(item) ? '' : item.word.lemma || '',
    })),
    hiddenSensesCount: Math.max(otherSenses.length - MAX_OTHER_SENSES, 0),
    source: removeVersion(shownWord.source),
  }
}

/**
 * gets the message for the lexicon popup when there is no entry to show for a word
 * @param {object} status
 * @param {string|null} status.error - why the lexicon couldn't be found or downloaded
 * @param {boolean} status.isLoading - the lexicon, or the entries of the verse, are not loaded yet
 * @param {boolean} status.isMissing - the word was looked up, and the lexicon doesn't have it
 * @return {string} key in translation.json
 */
export function getLexiconMessageKey({ error, isLoading, isMissing }) {
  if (error) {
    return 'lexicon_popup.load_failed'
  }

  if (isLoading) {
    return 'lexicon_popup.loading'
  }
  // entries are only loaded for the current verse, so a word of another verse may not have been looked up
  return isMissing ? 'lexicon_popup.no_entry' : 'lexicon_popup.not_loaded'
}
