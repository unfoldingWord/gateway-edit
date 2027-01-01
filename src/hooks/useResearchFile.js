import { useEffect, useState } from 'react'
import { fetchResearchFile, getRawUrl } from '@utils/researchHelpers'

/**
 * Loads one file of the research data.
 * @param {object} repo - the repo that the file is in, see findResearchRepo
 * @param {string|null} path - path of the file in the repo, or null to not load anything
 * @return {{ status: 'loading'|'ready'|'missing'|'error', markdown: string|null, retry: function }}
 */
export default function useResearchFile(repo, path) {
  const [retryCount, setRetryCount] = useState(0)
  const [result, setResult] = useState({})
  const key = path ? `${getRawUrl(repo, path)}|${retryCount}` : null

  useEffect(() => {
    let cancelled = false // to ignore a late reply

    if (key) {
      fetchResearchFile(repo, path).then(markdown => {
        if (!cancelled) {
          setResult({ key, markdown, status: markdown === null ? 'missing' : 'ready' })
        }
      }).catch(error => {
        console.warn(`useResearchFile - could not load ${path}`, error)

        if (!cancelled) {
          setResult({ key, status: 'error' })
        }
      })
    }

    return () => {
      cancelled = true
    }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  const current = key && result.key === key ? result : { status: 'loading' }
  return {
    status: current.status,
    markdown: current.markdown ?? null,
    retry: () => setRetryCount(count => count + 1),
  }
}
