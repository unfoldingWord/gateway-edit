import {
  useCallback, useEffect, useRef, useState,
} from 'react'
import localforage from 'localforage'
import { loadGlBible } from 'translation-helps-rcl'
import { Suggester } from 'enhanced-word-aligner-rcl'
import { HTTP_CONFIG } from '@common/constants'
import { GlQuoteSuggester, getAlignedGlQuote, toSourceToken } from '@utils/glQuoteSuggester'
import {
  GlQuoteHistory,
  getGlQuoteHistoryName,
  makeTwlQuotePairs,
  parseTsv,
} from '@utils/glQuoteHistory'
import { getWords, quoteToSelection, verseObjectsToSegments } from '@utils/origQuoteHelpers'

// IndexedDB store for the saved GL quote history
const historyStorage = localforage.createInstance({ name: 'gl-quote-history', storeName: 'history' })

/**
 * decode a base64 file from the DCS contents API as UTF-8 text
 * @param {string} content
 * @return {string}
 */
function decodeBase64(content) {
  const binary = atob((content || '').replace(/\s/g, ''))
  return new TextDecoder().decode(Uint8Array.from(binary, c => c.charCodeAt(0)))
}

/**
 * the book's translationWords List file and its SHA
 * @return {Promise<{ sha: string, text: string }|null>} null if there is none
 */
async function fetchTwlFile({
  server, owner, languageId, ref, bookId, token,
}) {
  const repoUrl = `${server}/api/v1/repos/${owner}/${languageId}_twl`
  const path = `twl_${bookId.toUpperCase()}.tsv`
  const headers = token ? { Authorization: `token ${token}` } : {}
  const response = await fetch(`${repoUrl}/contents/${path}?ref=${encodeURIComponent(ref)}`, { headers })
  if (response.status === 404) {
    return null
  }
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} for ${path}`)
  }
  const file = await response.json()
  if (file?.content) {
    return { sha: file.sha, text: decodeBase64(file.content) }
  }
  // large files come without their content
  const raw = await fetch(`${repoUrl}/raw/${path}?ref=${encodeURIComponent(ref)}`, { headers })
  if (!raw.ok) {
    throw new Error(`HTTP ${raw.status} for ${path}`)
  }
  return { sha: file.sha, text: await raw.text() }
}

/**
 * The history GL quote suggestions are made from (plans/gl-quote-suggestions.md), for the current book:
 * - the literal bible's (ULT, or GLT for other GLs) alignments of the current book;
 * - the counts the word aligner saved for the books aligned in that bible and testament;
 * - the translationWords List selections of every book opened, saved per user, GL and testament (the
 *   current book's are saved here when its tWL file has changed);
 * - the user's own selections, saved when a row is saved with a GL Quote.
 * @param {object} params
 * @param {boolean} params.enabled
 * @param {string} params.username
 * @param {string} params.server
 * @param {string} params.owner
 * @param {string} params.languageId - the GL
 * @param {string} params.appRef - branch or tag of the resources
 * @param {string} params.bookId
 * @param {boolean} params.isNewTestament
 * @param {boolean} params.isOrigBookLoaded - the original-language book is loaded
 * @param {function} params.getOrigVerseObjectsForRef - (reference) => original-language verseObjects
 * @param {string} [params.token] - DCS token
 * @return {{
 *   status: 'idle'|'loading'|'ready'|'error',
 *   getSuggestions: function, getGlQuote: function, saveSelection: function, clearHistory: function,
 * }}
 */
export default function useGlQuoteHistory({
  enabled = true,
  username,
  server,
  owner,
  languageId,
  appRef,
  bookId,
  isNewTestament,
  isOrigBookLoaded,
  getOrigVerseObjectsForRef,
  token,
}) {
  const literalId = languageId === 'en' ? 'ult' : 'glt'
  const bookKey = (enabled && server && owner && languageId && bookId) ? `${server}|${owner}|${languageId}|${literalId}|${appRef}|${bookId}` : ''
  const [literalBook, setLiteralBook] = useState({ key: '', chapters: null })
  const [state, setState] = useState({ status: 'idle', suggester: null })
  const historyRef = useRef(null)
  const getOrigRef = useRef(getOrigVerseObjectsForRef)
  getOrigRef.current = getOrigVerseObjectsForRef

  // the current book of the literal bible
  useEffect(() => {
    if (!bookKey) {
      return undefined
    }
    let cancelled = false
    const config = { ...HTTP_CONFIG, server }
    loadGlBible(owner, `${languageId}_${literalId}`, config, appRef || 'master', { projectId: bookId, bookId })
      .then(bible => !cancelled && setLiteralBook({ key: bookKey, chapters: bible?.json?.chapters || null }))
      .catch(error => {
        console.warn(`useGlQuoteHistory - could not load ${languageId}_${literalId} ${bookId}`, error)
        !cancelled && setLiteralBook({ key: bookKey, chapters: null })
      })
    return () => {
      cancelled = true
    }
  }, [bookKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const chapters = literalBook.key === bookKey ? literalBook.chapters : null

  /** the literal-bible verse of a single-verse reference such as 1:3 (null for ranges and intros) */
  const getLiteralVerseObjects = useCallback((reference) => {
    const [chapter, verse] = (reference || '').split(':')
    return (/^\d+$/.test(chapter || '') && /^\d+$/.test(verse || '')) ? chapters?.[chapter]?.[verse]?.verseObjects || null : null
  }, [chapters])

  // build the suggester once the literal and original books are loaded
  const isLiteralLoaded = !!bookKey && literalBook.key === bookKey
  useEffect(() => {
    if (!isLiteralLoaded || !isOrigBookLoaded || !username) {
      return undefined
    }
    let cancelled = false
    setState({ status: 'loading', suggester: null })

    const build = async () => {
      const history = new GlQuoteHistory(historyStorage, getGlQuoteHistoryName(username, owner, languageId, isNewTestament))
      await history.load()

      // save the current book's tWL selections when its file has changed
      if (chapters) {
        try {
          const file = await fetchTwlFile({
            server, owner, languageId, ref: appRef || 'master', bookId, token,
          })
          if (file && history.needsUpdate(bookId, file.sha)) {
            const pairs = makeTwlQuotePairs(parseTsv(file.text), ref => getOrigRef.current?.(ref), getLiteralVerseObjects)
            await history.setBook(bookId, file.sha, pairs)
          }
        } catch (error) {
          console.warn(`useGlQuoteHistory - could not save the tWL selections of ${bookId}`, error)
        }
      }

      const suggester = new GlQuoteSuggester()
      for (const chapter of Object.values(chapters || {})) {
        for (const verse of Object.values(chapter || {})) {
          verse?.verseObjects && suggester.addAlignedVerse(verse.verseObjects)
        }
      }
      try {
        // the current book can be in these too, which makes it count twice, as the aligner itself does
        const groupName = Suggester.getLookupGroupName(`${owner}/${languageId}/${literalId}`, bookId)
        const { counts } = await Suggester.loadSavedLookupCounts(groupName)
        counts && suggester.addLookupCounts(counts)
      } catch (error) {
        console.warn('useGlQuoteHistory - could not read the aligner\'s saved counts', error)
      }
      for (const pair of [...await history.getBookPairs(), ...await history.getSelections()]) {
        suggester.addQuotePair(pair.glQuote, pair.tokens)
      }
      return { history, suggester }
    }

    build().then(({ history, suggester }) => {
      if (!cancelled) {
        historyRef.current = history
        setState({ status: 'ready', suggester })
      }
    }).catch(error => {
      console.warn('useGlQuoteHistory - failed', error)
      !cancelled && setState({ status: 'error', suggester: null })
    })
    return () => {
      cancelled = true
    }
  }, [isLiteralLoaded, isOrigBookLoaded, username, isNewTestament]) // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * original-language suggestions for a GL quote, best first
   * @param {string} glQuote
   * @param {object[]} segments - the original-language verse, from verseObjectsToSegments
   * @param {string} reference - e.g. 1:3, for the literal-bible verse's own alignments
   * @return {object[]} { selection, confidence, kinds }
   */
  const getSuggestions = useCallback((glQuote, segments, reference) => {
    if (!state.suggester || !isLiteralLoaded) {
      return []
    }
    return state.suggester.suggest(glQuote, segments, getLiteralVerseObjects(reference))
  }, [state.suggester, isLiteralLoaded, getLiteralVerseObjects])

  /**
   * the literal-bible text aligned to a quote, to start the GL Quote field with
   * @param {string} origWords
   * @param {string} occurrence
   * @param {object[]} segments
   * @param {string} reference
   * @return {string}
   */
  const getGlQuote = useCallback((origWords, occurrence, segments, reference) => {
    const literal = getLiteralVerseObjects(reference)
    if (!origWords || !literal || !segments?.length) {
      return ''
    }
    const { selection, matched } = quoteToSelection(origWords, occurrence, segments)
    if (!matched) {
      return ''
    }
    const words = getWords(segments)
    return getAlignedGlQuote(selection.map(index => toSourceToken(words[index].wordObject || {}, words[index].text)), literal)
  }, [getLiteralVerseObjects])

  /**
   * remembers the original words the user chose for a GL quote
   * @param {string} glQuote
   * @param {string} origWords
   * @param {string} occurrence
   * @param {object[]} origVerseObjects - the verse the quote is in
   */
  const saveSelection = useCallback((glQuote, origWords, occurrence, origVerseObjects) => {
    const history = historyRef.current
    if (!history || !glQuote?.trim() || !origWords) {
      return
    }
    const segments = verseObjectsToSegments(origVerseObjects)
    const { selection, matched } = quoteToSelection(origWords, occurrence, segments)
    if (!matched || !selection.length) {
      return
    }
    const words = getWords(segments)
    const tokens = selection.map(index => toSourceToken(words[index].wordObject || {}, words[index].text))
    history.addSelection(glQuote, tokens)
      .then(pair => state.suggester?.addQuotePair(pair.glQuote, pair.tokens))
      .catch(error => console.warn('useGlQuoteHistory - could not save the selection', error))
  }, [state.suggester])

  /** removes the saved tWL selections and the user's own selections for this user, GL and testament */
  const clearHistory = useCallback(async () => {
    await historyRef.current?.clear()
  }, [])

  let status = state.status
  if (!bookKey || !username) {
    status = 'idle'
  } else if (!isLiteralLoaded || !isOrigBookLoaded) {
    status = 'loading' // the previous book's suggester isn't used meanwhile
  }

  return {
    status,
    getSuggestions,
    getGlQuote,
    saveSelection,
    clearHistory,
  }
}
