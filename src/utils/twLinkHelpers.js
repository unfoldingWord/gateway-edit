// checks for the TWLink column of translationWords List (tWL) rows

export const TW_LINK_EXAMPLE = 'rc://*/tw/dict/bible/kt/god'
export const TW_CATEGORIES = ['kt', 'names', 'other']

// rc://<language or *>/tw/dict/bible/<category>/<article>
const TW_LINK_PATTERN = /^rc:\/\/([^/\s]+)\/tw\/dict\/bible\/([^/\s]+)\/([^/\s]+)$/

/**
 * Parse a TWLink such as `rc://*\/tw/dict/bible/kt/god`.
 * @param {string} twLink
 * @return {{
 *   status: 'empty'|'invalid'|'valid',
 *   message?: string,
 *   languageId?: string,
 *   category?: string,
 *   article?: string,
 *   path?: string,
 * }} path is the article's file in the tW repo, e.g. `bible/kt/god.md`
 */
export function parseTwLink(twLink) {
  const link = (twLink || '').trim()

  if (!link) {
    return { status: 'empty' }
  }

  const match = link.match(TW_LINK_PATTERN)

  if (!match) {
    return {
      status: 'invalid',
      message: `TWLink should look like ${TW_LINK_EXAMPLE}`,
    }
  }

  const [, languageId, category, article] = match

  if (!TW_CATEGORIES.includes(category)) {
    return {
      status: 'invalid',
      message: `TWLink category "${category}" should be one of ${TW_CATEGORIES.join(', ')}`,
    }
  }

  return {
    status: 'valid',
    languageId,
    category,
    article,
    path: `bible/${category}/${article}.md`,
  }
}

// results of earlier article lookups, so each article is fetched only once
const articleCache = new Map()

/**
 * clear the cached article lookups (for tests)
 */
export function clearTwArticleCache() {
  articleCache.clear()
}

/**
 * Check if a tW article exists, using the DCS contents API. Results are cached
 * (failed requests are not, so they are tried again next time).
 * @param {object} params
 * @param {string} params.server - DCS server URL
 * @param {string} params.owner - owner of the tW repo
 * @param {string} params.languageId - language of the tW repo (`<languageId>_tw`)
 * @param {string} params.path - article file in the repo, e.g. `bible/kt/god.md`
 * @param {string} [params.ref='master'] - branch or tag
 * @param {string} [params.token] - DCS token, for private repos
 * @param {function} [params.fetchFn=fetch]
 * @return {Promise<boolean|null>} true if found, false if not found, null if the check failed
 */
export function checkTwArticleExists({
  server,
  owner,
  languageId,
  path,
  ref = 'master',
  token,
  fetchFn = (...args) => fetch(...args),
}) {
  const repo = `${languageId}_tw`
  const url = `${server}/api/v1/repos/${owner}/${repo}/contents/${path}?ref=${encodeURIComponent(ref)}`

  if (articleCache.has(url)) {
    return articleCache.get(url)
  }

  const headers = token ? { Authorization: `token ${token}` } : {}
  const result = fetchFn(url, { headers })
    .then(response => {
      if (response.ok) {
        return true
      }
      if (response.status === 404) {
        return false
      }
      throw new Error(`HTTP ${response.status}`)
    })
    .catch(error => {
      console.warn(`checkTwArticleExists(${url}) failed`, error)
      articleCache.delete(url) // try again next time
      return null
    })

  articleCache.set(url, result)
  return result
}
