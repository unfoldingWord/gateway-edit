/**
 * Converts research files to HTML that is safe to show (plans/add-research-card.md)
 */
import DOMPurify from 'dompurify'
import { markdownToHtml } from 'markdown-translatable/dist/core'
import { getPageUrl, getRawUrl, resolveAddress } from '@utils/researchHelpers'
import { getLinkType, LINK_PATH_ATTRIBUTE } from '@utils/researchLinks'

const SANITIZE_OPTIONS = {
  USE_PROFILES: { html: true },
  ADD_ATTR: ['target'],
  // ids could be the same as those of other elements in the app
  FORBID_ATTR: ['class', 'id', 'name', 'style'],
  FORBID_TAGS: ['button', 'form', 'input', 'select', 'style', 'textarea'],
}

/**
 * @param {string} markdown
 * @param {object} repo - where the file is
 * @param {string} path - path of the file in the repo
 * @return {string} sanitized HTML, with full addresses for links and images
 */
export function getResearchHtml(markdown, repo, path) {
  // TRICKY - a parsed document is inert. Parsing in the page's own document would request the images before their
  // addresses are fixed.
  const { body } = new DOMParser().parseFromString(markdownToHtml({ markdown }), 'text/html')

  body.querySelectorAll('img').forEach(image => {
    const target = resolveAddress(image.getAttribute('src') || '', path)

    if (target) {
      image.setAttribute('src', target.url || getRawUrl(repo, target.path))
      image.setAttribute('loading', 'lazy')
    } else {
      image.remove()
    }
  })

  body.querySelectorAll('a').forEach(link => {
    const target = resolveAddress(link.getAttribute('href') || '', path)
    link.removeAttribute(LINK_PATH_ATTRIBUTE)

    if (target) {
      link.setAttribute('href', target.url || getPageUrl(repo, target.path))
      link.setAttribute('target', '_blank')
      link.setAttribute('rel', 'noopener noreferrer')

      if (target.path && getLinkType(target.path)) {
        link.setAttribute(LINK_PATH_ATTRIBUTE, target.path)
      }
    } else {
      link.removeAttribute('href')
    }
  })

  return DOMPurify.sanitize(body.innerHTML, SANITIZE_OPTIONS)
}
