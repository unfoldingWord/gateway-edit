/**
 * Links in the research data that open in the floating card (plans/add-research-card.md)
 */

/** attribute of links that open in the floating card: the path of the file in the repo */
export const LINK_PATH_ATTRIBUTE = 'data-research-path'

/**
 * @param {string} path - of a file in the repo
 * @return {'page'|'image'|null} null if the floating card can't show it, such as a .geojson file
 */
export function getLinkType(path) {
  if (/\.md$/i.test(path)) {
    return 'page'
  }
  return /\.(gif|jpe?g|png|svg|webp)$/i.test(path) ? 'image' : null
}

/**
 * @param {string} markdown
 * @return {string} text of its main heading, or an empty string
 */
export function getResearchTitle(markdown) {
  const [, title = ''] = (markdown || '').match(/^# +(.+)$/m) || []
  return title.replace(/\\(.)/g, '$1').trim()
}

/**
 * gets what to open from a click in the research
 * @param {MouseEvent} event
 * @return {{ path: string, type: string, caption: string }|null} null if the browser should handle the click. caption is
 *    the description and credit of an image.
 */
export function getClickedLink(event) {
  const link = event.target.closest('a')
  const path = link?.getAttribute(LINK_PATH_ATTRIBUTE)
  const isForBrowser = event.ctrlKey || event.metaKey || event.shiftKey || event.altKey // such as to open a new tab

  if (!path || isForBrowser) {
    return null
  }

  const type = getLinkType(path)
  // in the data, the paragraph after an image has its description and credit, which must stay with the image
  const caption = type === 'image' ? link.closest('p')?.nextElementSibling?.textContent : ''
  return {
    path, type, caption: caption || link.querySelector('img')?.alt || '',
  }
}
