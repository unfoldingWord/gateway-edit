/**
 * Finds the repo that has the research data for the Research card (plans/add-research-card.md)
 */
import {
  HTTP_GET_MAX_WAIT_TIME,
  RESEARCH_DEFAULT_LANGUAGE,
  RESEARCH_DEFAULT_OWNER,
  RESEARCH_REPO_SUFFIX,
  RESEARCH_SERVER,
} from '@common/constants'

const NOT_FOUND = 404
const DEFAULT_REF = 'master'

/**
 * @typedef {{ owner: string, repo: string, languageId: string, ref: string }} ResearchRepo
 */

// replies to earlier requests, by url. Failed requests and missing files or repos are not kept, so they are tried again
// next time. Otherwise a repo that is published while the app is open would not be found until the page is reloaded.
const cache = new Map()

export function clearResearchCache() {
  cache.clear()
}

/**
 * fetches from Door43. No login token is sent, since the repos are public.
 * @param {string} url
 * @param {function} readResponse - (response) => promise of the result
 * @return {Promise<any|null>} null if not found. Rejects on any other error, so it isn't mistaken for missing data.
 */
export function fetchCached(url, readResponse) {
  if (cache.has(url)) {
    return cache.get(url)
  }

  async function load() {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), HTTP_GET_MAX_WAIT_TIME)

    try {
      const response = await fetch(url, { signal: controller.signal })

      if (response.status === NOT_FOUND) {
        cache.delete(url)
        return null
      }

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} for ${url}`)
      }
      return await readResponse(response)
    } catch (error) {
      cache.delete(url)
      throw error
    } finally {
      clearTimeout(timer)
    }
  }

  const result = load()
  cache.set(url, result)
  return result
}

const isSameText = (a, b) => a.toLowerCase() === b.toLowerCase()

/**
 * @param {string} owner - current organization
 * @param {string} languageId - current gateway language
 * @return {{ owner: string, repo: string, languageId: string }[]} the repos to look for, best first, without duplicates
 */
export function getResearchRepoCandidates(owner, languageId) {
  return [
    [owner, languageId],
    [RESEARCH_DEFAULT_OWNER, languageId],
    [RESEARCH_DEFAULT_OWNER, RESEARCH_DEFAULT_LANGUAGE],
  ].filter(([owner_, languageId_]) => owner_ && languageId_)
    .map(([owner_, languageId_]) => ({
      owner: owner_,
      repo: `${languageId_}${RESEARCH_REPO_SUFFIX}`,
      languageId: languageId_,
    }))
    .filter((item, index, items) => (
      index === items.findIndex(({ owner: owner_, repo }) => isSameText(owner_, item.owner) && isSameText(repo, item.repo))
    ))
}

/** @return {boolean} true for the repo that is the last resort, unfoldingWord/en_resources */
export const isDefaultResearchRepo = ({ owner, languageId }) => (
  isSameText(owner, RESEARCH_DEFAULT_OWNER) && isSameText(languageId, RESEARCH_DEFAULT_LANGUAGE)
)

/**
 * finds the first repo that exists. Only a 404 moves on to the next one.
 * @param {string} [owner] - current organization; leave out for the default repo
 * @param {string} [languageId] - current gateway language; leave out for the default repo
 * @return {Promise<ResearchRepo>} rejects if a request fails, or if none of the repos exist
 */
export async function findResearchRepo(owner, languageId) {
  for (const candidate of getResearchRepoCandidates(owner, languageId)) {
    const url = `${RESEARCH_SERVER}/api/v1/repos/${encodeURIComponent(candidate.owner)}/${encodeURIComponent(candidate.repo)}`
    // eslint-disable-next-line no-await-in-loop
    const found = await fetchCached(url, response => response.json())

    if (found) {
      return { ...candidate, ref: found.default_branch || DEFAULT_REF }
    }
  }
  throw new Error('No research repo was found')
}
