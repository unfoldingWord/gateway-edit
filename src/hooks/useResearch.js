import { useEffect, useState } from 'react'
import { getResearchPath, loadResearch } from '@utils/researchHelpers'

/**
 * Loads the research for a verse, or the summary of its chapter.
 * @param {object} params
 * @param {string} params.owner - current organization
 * @param {string} params.languageId - current gateway language
 * @param {string} params.bookId
 * @param {string|number} params.chapter
 * @param {string|number} params.verse
 * @param {boolean} params.isChapterView - true for the chapter's summary
 * @return {{
 *   status: 'loading'|'ready'|'missing'|'error',
 *   markdown: string|null,
 *   path: string|null,
 *   repo: object|null,
 *   hasEnglish: boolean,
 *   showEnglish: function,
 *   retry: function,
 * }} missing means that there is no research. hasEnglish is then true if showEnglish() would show some.
 */
export default function useResearch({
  owner, languageId, bookId, chapter, verse, isChapterView,
}) {
  const path = getResearchPath({ bookId, chapter, verse }, isChapterView)
  const fileKey = [owner, languageId, path].join('|')
  const [englishFileKey, setEnglishFileKey] = useState(null) // the file to show in English, so others are not
  const [retryCount, setRetryCount] = useState(0)
  const [result, setResult] = useState({})
  const useEnglish = englishFileKey === fileKey
  const key = [fileKey, useEnglish, retryCount].join('|')

  useEffect(() => {
    let cancelled = false // to ignore a late reply

    if (owner && languageId) {
      loadResearch({
        owner, languageId, path, useEnglish,
      }).then(loaded => {
        if (!cancelled) {
          setResult({ ...loaded, key, status: loaded.markdown === null ? 'missing' : 'ready' })
        }
      }).catch(error => {
        console.warn(`useResearch - could not load ${path}`, error)

        if (!cancelled) {
          setResult({ key, status: 'error' })
        }
      })
    }

    return () => {
      cancelled = true
    }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  // until the effect above has loaded it, the result is for the previous file
  const current = result.key === key ? result : { status: 'loading' }

  return {
    status: current.status,
    markdown: current.markdown ?? null,
    path,
    repo: current.repo || null,
    hasEnglish: !!current.hasEnglish,
    showEnglish: () => setEnglishFileKey(fileKey),
    retry: () => setRetryCount(count => count + 1),
  }
}
