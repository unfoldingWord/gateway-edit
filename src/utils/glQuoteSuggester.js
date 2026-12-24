// Suggests original-language words for a gateway-language (GL) quote.
// See plans/gl-quote-suggestions.md.
//
// It works like enhanced-word-aligner-rcl's LookupSuggester, but the other way round: counts of which
// original-language words each GL phrase and GL word were aligned to, from
//   - alignments in the literal bible (ULT/GLT) of the current book,
//   - the counts the word aligner saved for the books the user aligned (inverted),
//   - translationWords List rows (GL quote -> OrigWords) of every book opened, and the user's own choices.
// Original-language words are keyed at the aligner's 4 levels, most specific first: full Strong's number,
// Strong's without Hebrew prefixes, lemma, surface form.
//
// TRICKY - imported from the file, not the package index, so Jest can load it (see jest.config.js);
// the package index exports the same functions as Suggester.*
import { normalizeTarget, sourceKeys } from 'enhanced-word-aligner-rcl/dist/suggester/LookupSuggester'
import { getWords } from './origQuoteHelpers'

const LEVELS = 4
// alignment occurrences are counted on the exact text, so words are matched on it too (accents included)
const nfc = (text) => (text || '').normalize('NFC').trim()

export const DEFAULT_GL_SUGGESTER_OPTIONS = {
  /** score multiplier per key level: [strong, strong without prefix, lemma, surface] */
  levelWeights: [1, 0.9, 0.8, 0.6],
  /** added to each denominator, so rarely seen GL phrases get lower confidence */
  smoothing: 1,
  /** confidence of a suggestion taken from the alignments of the literal-bible verse itself */
  alignedConfidence: 0.95,
  /** weight of candidates built word by word, relative to whole-phrase matches */
  wordModelWeight: 0.8,
  /** a GL word's best original word is used only when its probability is at least this */
  minWordProb: 0.05,
  /** most words between two parts of a phrase candidate in the verse */
  maxSourceGap: 4,
  /** score multiplier for each word skipped inside a word-built candidate */
  gapPenalty: 0.9,
  /** weight of a translationWords List or saved selection pair, relative to one alignment */
  quotePairWeight: 2,
  /** suggestions below this confidence are dropped */
  minConfidence: 0.05,
  /** most suggestions returned */
  maxSuggestions: 10,
}

const num = (value, fallback = 1) => {
  const n = parseInt(value, 10)
  return Number.isFinite(n) ? n : fallback
}

/**
 * normalized words of a GL quote, without the gap markers `&` and `…`
 * @param {string} glQuote
 * @return {string[]}
 */
export function glQuoteWords(glQuote) {
  return (glQuote || '')
    .replace(/…|\.\.\./g, ' ')
    .split(/[\s&]+/)
    .map(normalizeTarget)
    .filter(Boolean)
}

/**
 * keys for a group of original-language words at each level, joined in verse order; '' when a member
 * lacks the level. The same keys as the aligner's LookupSuggester, so its counts can be used directly.
 * @param {object[]} tokens - { text, strong, lemma, morph }
 * @return {string[]} e.g. ['0|G14010', '', '2|δοῦλος', '3|δοῦλος']
 */
export function groupLevelKeys(tokens) {
  const perToken = tokens.map(sourceKeys)
  const keys = []
  for (let level = 0; level < LEVELS; level++) {
    // fall back to the more specific key when this level isn't distinct (bare strong)
    const parts = perToken.map(k => k[level] || (level === 1 ? k[0] : ''))
    keys.push(parts.length && parts.every(Boolean) ? `${level}|${parts.join('+')}` : '')
  }
  return keys
}

/**
 * an original-language word as a suggester token
 * @param {object} wordObject - verse object of a word, or the attributes of a \zaln milestone
 * @param {string} [text] - its text when it isn't wordObject.text (milestone content)
 * @return {object} { text, strong, lemma, morph, occurrence, occurrences }
 */
export function toSourceToken(wordObject, text) {
  return {
    text: text ?? wordObject?.text ?? '',
    strong: wordObject?.strong || '',
    lemma: wordObject?.lemma || '',
    morph: wordObject?.morph || '',
    occurrence: num(wordObject?.occurrence),
    occurrences: num(wordObject?.occurrences),
  }
}

/**
 * Reads the alignments of a literal-bible verse: nested \zaln milestones around the GL words.
 * Words aligned to the same original words are one alignment, even when they are not next to each other.
 * @param {object[]} verseObjects - of the literal-bible verse
 * @return {{ target: object[], alignments: { source: object[], target: number[] }[] }}
 *   target: the verse's GL words { text, occurrence, occurrences } in order; alignments: the original
 *   words (tokens) and indexes into target of each alignment
 */
export function getVerseAlignments(verseObjects) {
  const target = []
  const byKey = new Map()

  const walk = (objects, stack) => {
    for (const object of objects || []) {
      if (!object) {
        continue
      }
      if (object.type === 'milestone' && object.tag === 'zaln') {
        walk(object.children, [...stack, toSourceToken(object, object.content)])
      } else if (object.type === 'word') {
        const index = target.length
        target.push({ text: object.text || '', occurrence: num(object.occurrence), occurrences: num(object.occurrences) })
        if (stack.length) {
          const key = stack.map(token => `${token.text}:${token.occurrence}`).join('|')
          if (!byKey.has(key)) {
            byKey.set(key, { source: stack, target: [] })
          }
          byKey.get(key).target.push(index)
        }
      } else if (object.children) {
        walk(object.children, stack)
      }
    }
  }

  walk(verseObjects, [])
  return { target, alignments: [...byKey.values()] }
}

/** adds `by` to counts[outer][inner] */
function bump(counts, outer, inner, by = 1) {
  let values = counts.get(outer)
  if (!values) {
    values = new Map()
    counts.set(outer, values)
  }
  values.set(inner, (values.get(inner) || 0) + by)
}

/** total count for `${level}|${outer}` over all inner keys of that level */
function bumpTotal(totals, level, outer, by) {
  const key = `${level}|${outer}`
  totals.set(key, (totals.get(key) || 0) + by)
}

const levelOf = (key) => parseInt(key, 10)

export class GlQuoteSuggester {
  constructor(options = {}) {
    this.options = { ...DEFAULT_GL_SUGGESTER_OPTIONS, ...options }
    /** GL phrase -> original group key (`${level}|a+b`) -> count */
    this.phraseCounts = new Map()
    /** `${level}|${GL phrase}` -> count over all keys of that level */
    this.phraseTotals = new Map()
    /** GL word -> single original key (`${level}|a`) -> count */
    this.wordCounts = new Map()
    /** `${level}|${GL word}` -> count over all keys of that level */
    this.wordTotals = new Map()
  }

  /**
   * counts one aligned GL phrase and its original words
   * @param {string[]} glWords - normalized GL words, in verse order
   * @param {object[]} sourceTokens - original words, in verse order
   * @param {number} [weight=1]
   * @param {boolean} [countWords=true] - also count each GL word with each original word
   */
  addPair(glWords, sourceTokens, weight = 1, countWords = true) {
    if (!glWords.length || !sourceTokens.length) {
      return
    }
    const phrase = glWords.join(' ')
    for (const key of groupLevelKeys(sourceTokens)) {
      if (key) {
        bump(this.phraseCounts, phrase, key, weight)
        bumpTotal(this.phraseTotals, levelOf(key), phrase, weight)
      }
    }
    if (!countWords) {
      return
    }
    for (const word of new Set(glWords)) {
      for (const token of sourceTokens) {
        for (const key of groupLevelKeys([token])) {
          if (key) {
            bump(this.wordCounts, word, key, weight)
            bumpTotal(this.wordTotals, levelOf(key), word, weight)
          }
        }
      }
    }
  }

  /**
   * counts the alignments of a literal-bible verse
   * @param {object[]} verseObjects
   * @param {number} [sign=1] - -1 takes them away again (e.g. when the verse changes)
   */
  addAlignedVerse(verseObjects, sign = 1) {
    const { target, alignments } = getVerseAlignments(verseObjects)
    for (const alignment of alignments) {
      const glWords = [...alignment.target].sort((a, b) => a - b)
        .map(index => normalizeTarget(target[index].text)).filter(Boolean)
      this.addPair(glWords, alignment.source, sign)
    }
  }

  /**
   * counts a whole quote chosen by a person: a translationWords List row or a saved selection. Only the
   * whole phrase is counted, since which GL word goes with which original word isn't known.
   * @param {string} glQuote
   * @param {object[]} sourceTokens - original words of the quote, in verse order
   * @param {number} [times=1]
   */
  addQuotePair(glQuote, sourceTokens, times = 1) {
    this.addPair(glQuoteWords(glQuote), sourceTokens, this.options.quotePairWeight * times, false)
  }

  /**
   * adds counts the word aligner saved (a LookupSuggester), inverted: original key -> GL phrase becomes
   * GL phrase -> original key
   * @param {object} lookup - LookupSuggester with phraseCounts and wordCounts
   * @param {number} [sign=1] - -1 takes them away again
   */
  addLookupCounts(lookup, sign = 1) {
    for (const [key, phrases] of lookup?.phraseCounts || []) {
      for (const [phrase, count] of phrases) {
        bump(this.phraseCounts, phrase, key, sign * count)
        bumpTotal(this.phraseTotals, levelOf(key), phrase, sign * count)
      }
    }
    for (const [key, words] of lookup?.wordCounts || []) {
      if (key.includes('+')) {
        continue // only single original words are used word by word
      }
      for (const [word, count] of words) {
        bump(this.wordCounts, word, key, sign * count)
        bumpTotal(this.wordTotals, levelOf(key), word, sign * count)
      }
    }
  }

  /**
   * Suggests original-language words of a verse for a GL quote, best first.
   * @param {string} glQuote
   * @param {object[]} segments - the original-language verse, from verseObjectsToSegments
   * @param {object[]} [literalVerseObjects] - the literal-bible verse, for suggestions from its own alignments
   * @return {{ selection: number[], confidence: number, kinds: string[] }[]} selection is word indexes
   *   (as in quoteToSelection); kinds are 'aligned', 'phrase' and/or 'word'
   */
  suggest(glQuote, segments, literalVerseObjects) {
    const o = this.options
    const glWords = glQuoteWords(glQuote)
    const words = getWords(segments || [])
    if (!glWords.length || !words.length) {
      return []
    }
    const tokens = words.map(word => toSourceToken(word.wordObject || {}, word.text))
    const tokenKeys = tokens.map(token => groupLevelKeys([token]))

    const candidates = [
      ...alignedCandidates(glQuote, words, literalVerseObjects, o),
      ...this.phraseCandidates(glWords.join(' '), tokenKeys),
      ...this.wordCandidates(glWords, tokenKeys),
    ]

    // the same words suggested in several ways: keep the best confidence and every kind
    const merged = new Map()
    for (const candidate of candidates) {
      const selection = [...new Set(candidate.selection)].sort((a, b) => a - b)
      const key = selection.join(',')
      const existing = merged.get(key)
      if (!existing) {
        merged.set(key, { selection, confidence: candidate.confidence, kinds: [candidate.kind] })
      } else {
        existing.confidence = Math.max(existing.confidence, candidate.confidence)
        existing.kinds.includes(candidate.kind) || existing.kinds.push(candidate.kind)
      }
    }

    const span = (selection) => selection[selection.length - 1] - selection[0] + 1 - selection.length
    return [...merged.values()]
      .filter(s => s.confidence >= o.minConfidence)
      .map(s => ({ ...s, confidence: Math.min(1, s.confidence) }))
      .sort((a, b) => (b.confidence - a.confidence) || (span(a.selection) - span(b.selection)) || (a.selection[0] - b.selection[0]))
      .slice(0, o.maxSuggestions)
  }

  /** candidates from GL phrases seen whole: every place in the verse their original words occur in order */
  phraseCandidates(phrase, tokenKeys) {
    const o = this.options
    const keys = this.phraseCounts.get(phrase)
    if (!keys) {
      return []
    }
    const candidates = []
    for (const [key, count] of keys) {
      if (count <= 0) {
        continue
      }
      const level = levelOf(key)
      const parts = key.slice(key.indexOf('|') + 1).split('+')
      const total = this.phraseTotals.get(`${level}|${phrase}`) || 0
      const confidence = Math.min(1, count / (total + o.smoothing)) * o.levelWeights[level]
      for (const match of findInOrder(parts, tokenKeys.map(k => k[level]?.slice(k[level].indexOf('|') + 1)), o.maxSourceGap)) {
        candidates.push({ selection: match, confidence, kind: 'phrase' })
      }
    }
    return candidates
  }

  /** probability that a GL word goes with each verse word: its best level, weighted */
  wordProbabilities(word, tokenKeys) {
    const o = this.options
    const counts = this.wordCounts.get(word)
    return tokenKeys.map(keys => {
      let best = 0
      keys.forEach((key, level) => {
        const count = key && counts?.get(key)
        if (count > 0) {
          const total = this.wordTotals.get(`${level}|${word}`) || 0
          best = Math.max(best, Math.min(1, count / (total + o.smoothing)) * o.levelWeights[level])
        }
      })
      return best
    })
  }

  /**
   * candidates built word by word: each GL word's most likely verse word. When the most confident GL word
   * occurs more than once in the verse, there is a candidate around each of its occurrences.
   */
  wordCandidates(glWords, tokenKeys) {
    const o = this.options
    const probs = glWords.map(word => this.wordProbabilities(word, tokenKeys))
    const bestOf = probs.map(p => Math.max(0, ...p))
    const anchorWord = bestOf.indexOf(Math.max(...bestOf))
    if (bestOf[anchorWord] < o.minWordProb) {
      return []
    }
    // verse words as good as the anchor's best, e.g. each occurrence of a repeated word
    const anchors = probs[anchorWord]
      .map((p, index) => ({ p, index }))
      .filter(({ p }) => p >= bestOf[anchorWord] * 0.999)
      .map(({ index }) => index)

    return anchors.map(anchor => {
      const picks = new Map() // verse word -> probability
      let total = 0
      probs.forEach((p, w) => {
        if (w === anchorWord) {
          picks.set(anchor, Math.max(picks.get(anchor) || 0, p[anchor]))
          total += p[anchor]
          return
        }
        // the best word for this GL word; among equals, the nearest to the anchor
        let best = -1
        p.forEach((prob, index) => {
          if (prob < o.minWordProb) {
            return
          }
          if (best < 0 || prob > p[best] + 1e-9 ||
              (Math.abs(prob - p[best]) <= 1e-9 && Math.abs(index - anchor) < Math.abs(best - anchor))) {
            best = index
          }
        })
        if (best >= 0) {
          picks.set(best, Math.max(picks.get(best) || 0, p[best]))
          total += p[best]
        }
      })
      const selection = [...picks.keys()].sort((a, b) => a - b)
      const gaps = selection[selection.length - 1] - selection[0] + 1 - selection.length
      const confidence = (total / glWords.length) * o.wordModelWeight * (o.gapPenalty ** gaps)
      return { selection, confidence, kind: 'word' }
    })
  }
}

/**
 * every place the parts occur in order in the list, with at most maxGap other items between two parts
 * @param {string[]} parts
 * @param {string[]} list
 * @param {number} maxGap
 * @return {number[][]} index lists
 */
function findInOrder(parts, list, maxGap) {
  const matches = []
  const search = (partIndex, from, acc) => {
    if (matches.length > 20) {
      return
    }
    if (partIndex === parts.length) {
      matches.push([...acc])
      return
    }
    const limit = partIndex === 0 ? list.length : Math.min(list.length, from + maxGap + 1)
    for (let i = from; i < limit; i++) {
      if (list[i] && list[i] === parts[partIndex]) {
        acc.push(i)
        search(partIndex + 1, i + 1, acc)
        acc.pop()
      }
    }
  }
  search(0, 0, [])
  return matches
}

/**
 * Suggestions from the literal-bible verse's own alignments: where the GL quote's words occur in the
 * verse (in order, a few words apart at most), the original words they are aligned to.
 * @param {string} glQuote
 * @param {object[]} words - original-language words, from getWords
 * @param {object[]} literalVerseObjects
 * @param {object} o - options
 */
export function alignedCandidates(glQuote, words, literalVerseObjects, o = DEFAULT_GL_SUGGESTER_OPTIONS) {
  const glWords = glQuoteWords(glQuote)
  if (!glWords.length || !literalVerseObjects?.length) {
    return []
  }
  const { target, alignments } = getVerseAlignments(literalVerseObjects)
  const normTarget = target.map(word => normalizeTarget(word.text))
  const sourceOf = new Map() // target index -> original tokens aligned to it
  alignments.forEach(alignment => alignment.target.forEach(index => sourceOf.set(index, alignment.source)))
  // original word by text and occurrence (the first, if a joined verse range repeats one)
  const wordIndexOf = new Map()
  words.forEach((word, index) => {
    const key = `${nfc(word.text)}:${num(word.wordObject?.occurrence)}`
    wordIndexOf.has(key) || wordIndexOf.set(key, index)
  })

  const candidates = []
  for (const match of findInOrder(glWords, normTarget, 3)) {
    const selection = new Set()
    let aligned = 0
    for (const index of match) {
      const source = sourceOf.get(index)
      if (!source) {
        continue
      }
      aligned++
      for (const token of source) {
        const wordIndex = wordIndexOf.get(`${nfc(token.text)}:${token.occurrence}`)
        if (wordIndex !== undefined) {
          selection.add(wordIndex)
        }
      }
    }
    if (selection.size) {
      candidates.push({ selection: [...selection], confidence: o.alignedConfidence * (aligned / match.length), kind: 'aligned' })
    }
  }
  return candidates
}

/**
 * The GL words of a literal-bible verse aligned to some original words, in verse order, with ` & `
 * where words are skipped (like the glQuote that translation-helps-rcl shows for tWL rows).
 * @param {object[]} sourceTokens - original words { text, occurrence }
 * @param {object[]} literalVerseObjects
 * @return {string} '' when none of the words are aligned
 */
export function getAlignedGlQuote(sourceTokens, literalVerseObjects) {
  if (!sourceTokens?.length || !literalVerseObjects?.length) {
    return ''
  }
  const wanted = new Set(sourceTokens.map(token => `${nfc(token.text)}:${num(token.occurrence)}`))
  const { target, alignments } = getVerseAlignments(literalVerseObjects)
  const indexes = new Set()
  for (const alignment of alignments) {
    if (alignment.source.some(token => wanted.has(`${nfc(token.text)}:${token.occurrence}`))) {
      alignment.target.forEach(index => indexes.add(index))
    }
  }
  const sorted = [...indexes].sort((a, b) => a - b)
  return sorted.map((index, k) => (k && index !== sorted[k - 1] + 1 ? '& ' : '') + target[index].text).join(' ')
}
