// checks for the TWLink column of translationWords List (tWL) rows

export const TW_LINK_EXAMPLE = 'rc://*/tw/dict/bible/kt/god'
export const TW_CATEGORIES = ['kt', 'names', 'other']

/**
 * A check message for the UI to translate: `translate(key, params)`, with keys in
 * src/common/translation.json. Checks return these instead of text so this file
 * has no dependency on the localization code.
 * @typedef {{ key: string, params?: object }} CheckMessage
 */

// rc://<language or *>/tw/dict/bible/<category>/<article>
const TW_LINK_PATTERN = /^rc:\/\/([^/\s]+)\/tw\/dict\/bible\/([^/\s]+)\/([^/\s]+)$/

/**
 * Parse a TWLink such as `rc://*\/tw/dict/bible/kt/god`.
 * @param {string} twLink
 * @return {{
 *   status: 'empty'|'invalid'|'valid',
 *   messages?: CheckMessage[],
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
      messages: [{ key: 'check.twlink_format', params: { example: TW_LINK_EXAMPLE } }],
    }
  }

  const [, languageId, category, article] = match

  if (!TW_CATEGORIES.includes(category)) {
    return {
      status: 'invalid',
      messages: [{ key: 'check.twlink_category', params: { category, categories: TW_CATEGORIES.join(', ') } }],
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
 * Check if a tW or tA article exists, using the DCS contents API. Results are cached
 * (failed requests are not, so they are tried again next time).
 * @param {object} params
 * @param {string} params.server - DCS server URL
 * @param {string} params.owner - owner of the repo
 * @param {string} params.languageId - language of the repo (`<languageId>_<resourceId>`)
 * @param {string} params.resourceId - `tw` or `ta`
 * @param {string} params.path - article file in the repo, e.g. `bible/kt/god.md`
 * @param {string} [params.ref='master'] - branch or tag
 * @param {string} [params.token] - DCS token, for private repos
 * @param {function} [params.fetchFn=fetch]
 * @return {Promise<boolean|null>} true if found, false if not found, null if the check failed
 */
export function checkArticleExists({
  server,
  owner,
  languageId,
  resourceId,
  path,
  ref = 'master',
  token,
  fetchFn = (...args) => fetch(...args),
}) {
  const repo = `${languageId}_${resourceId}`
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
      console.warn(`checkArticleExists(${url}) failed`, error)
      articleCache.delete(url) // try again next time
      return null
    })

  articleCache.set(url, result)
  return result
}

/**
 * Check if a tW article exists (see checkArticleExists)
 * @param {object} params
 * @return {Promise<boolean|null>}
 */
export function checkTwArticleExists(params) {
  return checkArticleExists({ ...params, resourceId: 'tw' })
}

// tags used in the Tags column of tWL, separated by "; " (e.g. "keyterm; name")
export const TWL_TAGS = ['keyterm', 'name']

// the tag that the articles of each TWLink category have in the tWL data
const TAG_FOR_CATEGORY = {
  kt: 'keyterm',
  names: 'name',
}

/**
 * split a Tags value into its tags
 * @param {string} tags - e.g. 'keyterm; name'
 * @return {string[]}
 */
export function splitTags(tags) {
  return (tags || '').split(';').map(tag => tag.trim()).filter(Boolean)
}

/**
 * Check the Tags of a tWL row, alone and against its TWLink. In the tWL data
 * kt links are tagged `keyterm` (a few also `name`), names links `name`, and
 * other links have no tags.
 * @param {string} tags
 * @param {string} twLink
 * @return {{ status: 'empty'|'ok'|'invalid', messages?: CheckMessage[] }} one message for each problem found
 */
export function checkTags(tags, twLink) {
  const tagList = splitTags(tags)
  const problems = []

  const unknown = tagList.filter(tag => !TWL_TAGS.includes(tag))
  if (unknown.length) {
    problems.push({
      key: unknown.length > 1 ? 'check.tags_unknown_many' : 'check.tags_unknown_one',
      params: { tags: unknown.map(tag => `"${tag}"`).join(', ') },
    })
  }

  const duplicates = tagList.filter((tag, index) => tagList.indexOf(tag) !== index)
  if (duplicates.length) {
    problems.push({ key: 'check.tags_duplicate', params: { tag: duplicates[0] } })
  }

  const { status, category } = parseTwLink(twLink)
  if (status === 'valid') {
    const expectedTag = TAG_FOR_CATEGORY[category]
    if (expectedTag && !tagList.includes(expectedTag)) {
      problems.push({ key: 'check.tags_expected', params: { category, tag: expectedTag } })
    } else if (!expectedTag && tagList.length) {
      problems.push({ key: 'check.tags_none_expected', params: { category } })
    }
  }

  if (problems.length) {
    return { status: 'invalid', messages: problems }
  }
  return { status: tagList.length ? 'ok' : 'empty' }
}
