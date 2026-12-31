import localforage from 'localforage'
import { get, removeRepoZip } from 'gitea-react-toolkit'
import { core } from 'scripture-resources-rcl'
import { HTTP_CONFIG } from '@common/constants'
import { Localization } from 'enhanced-word-aligner-rcl'

// TRICKY - importing from direct path gets around exported css styles which crash nextjs
import {
  getStrongsParts,
  lexiconEntryIdFromStrongs,
  lexiconIdFromStrongs,
} from 'tc-ui-toolkit/lib/ScripturePane/helpers/lexiconHelpers'
import translations from '../common/translation.json'

// caches lexicons in indexDB
const GlossesStore = localforage.createInstance({
  driver: [localforage.INDEXEDDB],
  name: 'gloss-store',
})

export function getOriginalLanguageStr(isNT) {
  const OrigLang = isNT ? 'Greek' : 'Hebrew'
  return OrigLang
}

/**
 * Searches for the best lexicon for languageId, falling back to en if none is found for languageId. Tries these
 *    owner/language pairs in order and stops at the first whose repo has a release with a json lexicon project (see
 *    getLexiconData):
 *    1. owner/languageId
 *    2. unfoldingWord/languageId
 *    3. test_org/languageId
 *    4. owner/en
 *    5. unfoldingWord/en
 *    Some pairs are tried twice when owner is unfoldingWord or test_org. Logs an error if nothing is found.
 * @param {string} languageId - language of the lexicon to look for
 * @param {string} server - DCS server URL
 * @param {string} owner - DCS organization to look in first
 * @param {function} setLexConfig - for saving the found lexicon's configuration
 * @param {boolean} isNT - true for the Greek lexicon (ugl), false for the Hebrew lexicon (uhl)
 * @return {Promise<{owner, server, resourceId: string, httpConfig: {cache: {maxAge: number}, timeout: number}, lexiconPath: *, languageId}|null>}
 */
export async function findBestLexicon(
  languageId,
  server,
  owner,
  setLexConfig,
  isNT) {
  const OrigLang = getOriginalLanguageStr(isNT)
  const searchOrder = [
    {
      owner,
      languageId,
    },
    {
      owner: 'unfoldingWord',
      languageId,
    },
    {
      owner: 'test_org',
      languageId,
    },
    // fall back to en as language
    {
      owner,
      languageId: 'en',
    },
    {
      owner: 'unfoldingWord',
      languageId: 'en',
    },
  ]
  let lexConfig

  for (let search of searchOrder) {
    const searchLang = search.languageId
    const searchOwner = search.owner
    // eslint-disable-next-line no-await-in-loop
    lexConfig = await getLexiconData(searchLang, HTTP_CONFIG, server, searchOwner, isNT)

    if (lexConfig) {
      setLexConfig && setLexConfig(lexConfig)
      // console.log(`initLexicon() found ${OrigLang} Lexicon, ${searchOwner}/${searchLang}_${resourceId}\` success`, repository)
      break
    } else {
      // console.log(`initLexicon() - failure to find ${OrigLang} Lexicon in ${searchOwner}/${searchLang}_${resourceId}`)
    }
  }

  if (!lexConfig) {
    console.error(`initLexicon() - failure to find ${OrigLang} Lexicon`)
  }
  return lexConfig
}

/**
 * manifest project formats accepted for a lexicon (compared in lower case)
 * @type {string[]}
 */
const LEXICON_FORMATS = ['json', 'application/json']

/**
 * manifest project identifiers accepted for each lexicon resource id. The Hebrew lexicon may be identified as
 *   uhl or uhal in the manifest, whichever of the two its repo name ends in.
 * @type {object}
 */
const LEXICON_PROJECT_IDS = {
  ugl: ['ugl'],
  uhl: ['uhl', 'uhal'],
}

/**
 * repo name endings to try for each lexicon resource id, in order. The repo is `<languageId>_<ending>`.
 * @type {object}
 */
const LEXICON_REPO_IDS = {
  ugl: ['ugl'],
  uhl: ['uhal', 'uhl'],
}

/**
 * get the latest release of a repo from the DCS API. Drafts and prereleases are not included.
 * @param {string} server - DCS server URL
 * @param {string} owner
 * @param {string} repo - repo name, e.g. 'en_uhal'
 * @param {object} httpConfig
 * @return {Promise<{tag_name: string, published_at: string}|null>} null if the repo doesn't exist, has no
 *   release (404), has releases turned off (403) or can't be read
 */
async function getLatestRelease(server, owner, repo, httpConfig) {
  try {
    const release = await get({
      url: `${server}/api/v1/repos/${owner}/${repo}/releases/latest`,
      config: {
        ...httpConfig,
        server,
        skipNetworkCheck: true,
      },
      noCache: true,
    })
    return release?.tag_name ? release : null
  } catch (e) {
    console.warn(`getLatestRelease - no release found for ${owner}/${repo}: `, e?.message)
    return null
  }
}

/**
 * fetch the lexicon repo data. For Hebrew the repo `<languageId>_uhal` is tried first, then `<languageId>_uhl`
 *   (see LEXICON_REPO_IDS). A repo is accepted only if its manifest has a project whose identifier
 *   is accepted for the lexicon (ugl for Greek, uhl or uhal for Hebrew, see LEXICON_PROJECT_IDS) and whose
 *   format is one of LEXICON_FORMATS ('json' or 'application/json'). Only the latest release of a repo is used:
 *   a repo with no release is skipped.
 *   In the returned config, ref is the tag of that release and releasedAt is its publish date.
 *   In the returned config, resourceId is always ugl or uhl, since it is matched with the lexicon id of strongs
 *   numbers. repoResourceId is the ending of the repo name (ugl, uhal or uhl): use it to get the repo name.
 * @param {string} languageId
 * @param {object} httpConfig
 * @param {string} server
 * @param {string} owner
 * @param {boolean} isNT
 * @return {Promise<{owner, server, resourceId: (string), repoResourceId: (string), httpConfig: {cache: {maxAge: number}, timeout: number}, lexiconPath: *, ref: string, releasedAt: string, languageId}|null>}
 */
export async function getLexiconData(
  languageId,
  httpConfig,
  server,
  owner,
  isNT) {
  const config_ = {
    server,
    ...httpConfig,
    noCache: true,
    skipNetworkCheck: true,
  }
  const origLangId = isNT ? 'el-x-koine' : 'hbo'
  const resourceId = core.getLexiconResourceID(isNT)
  const projectIds = LEXICON_PROJECT_IDS[resourceId]

  for (const repoResourceId of LEXICON_REPO_IDS[resourceId]) {
    // eslint-disable-next-line no-await-in-loop
    const release = await getLatestRelease(server, owner, `${languageId}_${repoResourceId}`, httpConfig)

    if (!release) {
      continue
    }

    const ref = release.tag_name
    let results

    try {
      // eslint-disable-next-line no-await-in-loop
      results = await core.getResourceManifest({
        username: owner,
        languageId,
        resourceId: repoResourceId,
        config: config_,
        fullResponse: true,
        ref,
      })
    } catch (e) {
      console.warn(`getLexiconData failed ${languageId}_${repoResourceId}: `, e)
    }

    const lexicon = results?.manifest?.projects?.find(item => (
      projectIds.includes(item.identifier) && LEXICON_FORMATS.includes(item.format?.toLowerCase())
    ))
    let lexiconPath = lexicon?.path

    if (lexiconPath) {
      if (lexiconPath.substr(0, 2) === './') {
        lexiconPath = lexiconPath.substr(2)
      }

      return {
        httpConfig: HTTP_CONFIG,
        server,
        owner,
        languageId,
        resourceId,
        repoResourceId,
        lexiconPath,
        ref,
        releasedAt: release.published_at,
        origLangId,
      }
    }
  }

  return null
}

/**
 * save the glosses extracted from a lexicon in IndexedDB (gloss-store)
 * @param {string} glossesCachePath - key of the lexicon, `server/owner/languageId_repoResourceId/ref`
 * @param {object} data - glosses keyed by lexicon entry id
 * @return {Promise<void>}
 */
export async function saveToGlossesStore(glossesCachePath, data) {
  await GlossesStore.setItem(glossesCachePath, data)
}

/**
 * get the glosses extracted from a lexicon from IndexedDB (gloss-store)
 * @param {string} glossesCachePath - key of the lexicon, `server/owner/languageId_repoResourceId/ref`
 * @return {Promise<object|null>} glosses keyed by lexicon entry id, or null if none are stored
 */
export async function fetchFromGlossesStore(glossesCachePath) {
  const data = await GlossesStore.getItem(glossesCachePath)
  return data
}

/**
 * key in gloss-store of the publish date of the lexicon release that the stored zip and glosses came from
 * @param {string} glossesCachePath - key of the lexicon, `server/owner/languageId_repoResourceId/ref`
 * @return {string}
 */
function getLexiconReleasedAtKey(glossesCachePath) {
  return `${glossesCachePath}|released_at`
}

/**
 * get the publish date of the lexicon release whose zip is stored, saved by saveLexiconReleasedAt()
 * @param {string} glossesCachePath - key of the lexicon, `server/owner/languageId_repoResourceId/ref`
 * @return {Promise<string|null>} null if not saved
 */
export async function fetchLexiconReleasedAt(glossesCachePath) {
  return GlossesStore.getItem(getLexiconReleasedAtKey(glossesCachePath))
}

/**
 * save the publish date of the lexicon release whose zip was just stored
 * @param {string} glossesCachePath - key of the lexicon, `server/owner/languageId_repoResourceId/ref`
 * @param {string} releasedAt - release `published_at`, e.g. '2026-12-28T19:36:48Z'
 * @return {Promise<void>}
 */
export async function saveLexiconReleasedAt(glossesCachePath, releasedAt) {
  await GlossesStore.setItem(getLexiconReleasedAtKey(glossesCachePath), releasedAt)
}

/**
 * remove the zips and glosses stored for other versions of a lexicon repo (older releases, or the master branch
 *    that was used before releases), so they don't fill up IndexedDB
 * @param {object} lexConfig - config of the current lexicon, from getLexiconData()
 * @return {Promise<void>}
 */
export async function removeOtherLexiconVersions({
  server, owner, languageId, repoResourceId, ref,
}) {
  const repo = `${languageId}_${repoResourceId}`
  const prefix = `${server}/${owner}/${repo}/`
  const keys = (await GlossesStore.keys()).filter(key => key.startsWith(prefix))
  const otherRefs = new Set(keys.map(key => key.slice(prefix.length).split('|')[0]))
  otherRefs.delete(ref)

  for (const branch of otherRefs) {
    const otherKeys = keys.filter(key => key.slice(prefix.length).split('|')[0] === branch)

    // eslint-disable-next-line no-await-in-loop
    await removeRepoZip({
      server, owner, repo, branch,
    })
    // eslint-disable-next-line no-await-in-loop
    await Promise.all(otherKeys.map(key => GlossesStore.removeItem(key)))
  }
}

/**
 * remove the glosses extracted from a lexicon, and its saved release date, from IndexedDB (gloss-store)
 * @param {string} glossesCachePath - key of the lexicon, `server/owner/languageId_repoResourceId/ref`
 * @return {Promise<void>}
 */
export async function removeFromGlossesStore(glossesCachePath) {
  await GlossesStore.removeItem(glossesCachePath)
  await GlossesStore.removeItem(getLexiconReleasedAtKey(glossesCachePath))
}

/**
 * iterate through strongs numbers and extract glosses from lexicon repo zipped files. An entry whose file can't
 *    be read, isn't valid JSON or isn't a JSON object is skipped with a console warning, so one bad file doesn't
 *    stop the other glosses from loading.
 * @param {string} lexRepoName - name of the current repo (e.g. 'en_ugl')
 * @param {object} origlangLexConfig - config data for current original language lexicon
 * @param {array} strongs - strongs numbers to look up
 * @param {object} lexiconGlosses - glosses already extracted, keyed by lexicon entry id (e.g. 5 for G00050); new
 *    glosses are added to it
 * @param {object} repoFiles - zipped files containing gloss data
 * @return {Promise<boolean>} true if any glosses were added
 */
export async function extractGlossesFromRepoZip(
  lexRepoName,
  origlangLexConfig,
  strongs,
  lexiconGlosses,
  repoFiles) {
  const fileNames = repoFiles && Object.keys(repoFiles)
  let modified = false

  if (fileNames && fileNames.length) {
    const path = `${lexRepoName}/${origlangLexConfig?.lexiconPath}`

    for (let i = 0, l = strongs.length; i < l; i++) {
      const strongStr = strongs[i]
      const parts = getStrongsParts(strongStr) // hebrew words can be compound, so fetch each part

      for (let i = 0, len = parts.length; i < len; i++) {
        const part = parts[i]
        const strong = lexiconEntryIdFromStrongs(part)
        const glossID = lexiconIdFromStrongs(part)

        if ((glossID === origlangLexConfig.resourceId) && // if word is in this lexicon
          (!lexiconGlosses[strong])) { // if not found, lookup
          const fullPath = `${path}/${strong}.json`
          const fileObject = repoFiles[fullPath]

          if (fileObject) { // if strong number found
            try {
              // eslint-disable-next-line no-await-in-loop
              const fileData = await fileObject.async('string')
              const gloss = JSON.parse(fileData)

              if (gloss && (typeof gloss === 'object') && !Array.isArray(gloss)) {
                gloss.repo = lexRepoName
                lexiconGlosses[strong] = gloss
                modified = true
              } else {
                console.warn(`extractGlossesFromRepoZip - ${fullPath} is not a JSON object, skipping`)
              }
            } catch (e) {
              console.warn(`extractGlossesFromRepoZip - could not read ${fullPath}, skipping`, e)
            }
          }
        }
      }
    }
  }
  return modified
}

/**
 * get a copy of a gloss with its `brief` text and a line break put before its `long` text. The lexicon popups
 *    show only `long`, and render it as html, so the line break is a `<br/>`. The gloss is returned unchanged
 *    if either text is missing or both are the same.
 * @param {object} gloss - lexicon entry, not modified
 * @return {object}
 */
export function addBriefToLongGloss(gloss) {
  const brief = gloss?.brief
  const long = gloss?.long

  if (!brief || !long || (brief === long)) {
    return gloss
  }
  return { ...gloss, long: `${brief}<br/><br/>${long}` }
}

/**
 * gets the entries that the lexicon doesn't have, after extractGlossesFromRepoZip() has looked for them
 * @param {string[]} strongs - strongs numbers that were looked up; Hebrew ones can have several parts
 * @param {object} lexiconGlosses - glosses keyed by lexicon entry id
 * @return {string[]} lexicon entry ids
 */
export function getMissingEntryIds(strongs, lexiconGlosses) {
  const entryIds = (strongs || []).flatMap(strong => getStrongsParts(strong)).map(lexiconEntryIdFromStrongs)
  return [...new Set(entryIds)].filter(entryId => entryId && !lexiconGlosses[entryId]).map(String)
}

/**
 * lookup key in translations, if not found returns key
 * @param key
 * @return {*}
 */
export const translate = Localization.t

if (!Localization.is_initialized()) {
  const localeData = {
    en: translations
  }

  Localization.locale_init(localeData)
}

console.log(`Localization is initialized is ${Localization.is_initialized()}`)
