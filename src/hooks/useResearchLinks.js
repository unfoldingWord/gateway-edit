import { useRef, useState } from 'react'

const isSameLink = (a, b) => !!a && a.path === b.path && a.repo.owner === b.repo.owner && a.repo.repo === b.repo.repo

/**
 * What the floating card for research links shows. There is one card: another link replaces its content, and Back
 * returns to the previous content.
 * @return {{ link: object|null, canGoBack: boolean, openLink: function, goBack: function, close: function }} link is what
 *    was given to openLink: { repo, path, type, caption, fontSize }. It is null if the card is closed.
 */
export default function useResearchLinks() {
  const [history, setHistory] = useState([])
  const openerRef = useRef(null) // to return the focus to when the card closes

  function openLink(link) {
    if (!history.length) {
      openerRef.current = document.activeElement
    }
    setHistory(links => isSameLink(links[links.length - 1], link) ? links : [...links, link])
  }

  function close() {
    setHistory([])
    openerRef.current?.focus?.({ preventScroll: true })
    openerRef.current = null
  }

  return {
    link: history[history.length - 1] || null,
    canGoBack: history.length > 1,
    openLink,
    goBack: () => setHistory(links => links.slice(0, -1)),
    close,
  }
}
