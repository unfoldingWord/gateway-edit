/**
 * Paths, files and links of the research data (plans/add-research-card.md)
 */
import { RESEARCH_SERVER } from '@common/constants'
import { fetchCached, findResearchRepo, isDefaultResearchRepo } from '@utils/researchRepo'

const PATH_BASE = 'https://path.invalid/' // to resolve relative paths with URL

const encodePath = path => path.split('/').map(encodeURIComponent).join('/')

/**
 * @param {object} reference
 * @param {string} reference.bookId
 * @param {string|number} reference.chapter
 * @param {string|number} reference.verse - for a verse range, the first verse is used
 * @param {boolean} [isChapterView] - true for the chapter's summary
 * @return {string|null} path of the file in the repo, such as `rut/2/7.md`, or null if there can't be one (such as for a
 *    book's introduction)
 */
export function getResearchPath({ bookId, chapter, verse }, isChapterView = false) {
  const chapterNum = parseInt(chapter, 10)
  const verseName = `${verse}` === 'front' ? 'front' : parseInt(verse, 10)

  if (!bookId || !chapterNum || (!isChapterView && !verseName)) {
    return null
  }
  return `${bookId.toLowerCase()}/${chapterNum}/${isChapterView ? 'chapter' : verseName}.md`
}

/** address of a file's contents, for text and images */
export const getRawUrl = ({ owner, repo, ref }, path) => (
  `${RESEARCH_SERVER}/api/v1/repos/${owner}/${repo}/raw/${encodePath(path)}?ref=${encodeURIComponent(ref)}`
)

/** address of the Door43 page that shows a file */
export const getPageUrl = ({ owner, repo, ref }, path) => (
  `${RESEARCH_SERVER}/${owner}/${repo}/src/branch/${encodePath(ref)}/${encodePath(path)}`
)

/**
 * works out what a link or image address in a research file points to
 * @param {string} address - such as `../../articles/flora-3.1.1.md`
 * @param {string} filePath - path of the file that it is in, such as `rut/2/7.md`
 * @return {{ path: string }|{ url: string }|null} path of a file in the repo, or the url of a website. Null if it is
 *    neither, such as `javascript:`.
 */
export function resolveAddress(address, filePath) {
  try {
    const url = new URL(address, `${PATH_BASE}${encodePath(filePath)}`)

    if (url.origin === new URL(PATH_BASE).origin) {
      return { path: decodeURIComponent(url.pathname.slice(1)) }
    }
    return ['http:', 'https:'].includes(url.protocol) ? { url: url.href } : null
  } catch {
    return null
  }
}

/**
 * @param {object} repo
 * @param {string} path
 * @return {Promise<string|null>} the markdown, or null if there is no such file
 */
export const fetchResearchFile = (repo, path) => fetchCached(getRawUrl(repo, path), response => response.text())

/**
 * loads a research file from the best repo for the organization and language
 * @param {object} params
 * @param {string} params.owner - current organization
 * @param {string} params.languageId - current gateway language
 * @param {string|null} params.path - from getResearchPath
 * @param {boolean} [params.useEnglish] - true to use the default (English) repo instead
 * @return {Promise<{ repo: object, markdown: string|null, hasEnglish: boolean }>} markdown is null if there is no research.
 *    hasEnglish is true if there is none in a translated repo, but there is in the English one. Rejects on network errors.
 */
export async function loadResearch({
  owner, languageId, path, useEnglish = false,
}) {
  const repo = await (useEnglish ? findResearchRepo() : findResearchRepo(owner, languageId))
  const markdown = path ? await fetchResearchFile(repo, path) : null
  let hasEnglish = false

  if (path && markdown === null && !isDefaultResearchRepo(repo)) {
    hasEnglish = await fetchResearchFile(await findResearchRepo(), path) !== null
  }
  return { repo, markdown, hasEnglish }
}
