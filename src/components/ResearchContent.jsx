import React, { useMemo } from 'react'
import PropTypes from 'prop-types'
import Box from '@mui/material/Box'
import { getResearchHtml } from '@utils/researchHtml'
import { getClickedLink } from '@utils/researchLinks'

const contentStyle = {
  'lineHeight': 1.5,
  'overflowWrap': 'anywhere',
  '& h1': { fontSize: '1.4em', margin: '0.3em 0' },
  '& h2': { fontSize: '1.2em', margin: '1em 0 0.3em' },
  '& h3': { fontSize: '1.05em', margin: '0.8em 0 0.3em' },
  '& ul, & ol': { paddingInlineStart: '1.5em', margin: '0.5em 0' },
  '& a': { color: '#014263', textDecoration: 'underline' },
  '& img': { display: 'block', maxWidth: '100%', height: 'auto' },
  '& hr': { margin: '1em 0' },
}

/**
 * Shows a file of the research data.
 */
export default function ResearchContent({
  fontSize, markdown, onOpenLink, path, repo,
}) {
  const html = useMemo(() => getResearchHtml(markdown, repo, path), [markdown, repo, path])

  // TRICKY - the workspace's useResourceClickListener listens on window, and cancels the default action of every click.
  // Stop link clicks before they get there, so that they open, and its own pop-up doesn't.
  function onClick(event) {
    if (event.target.closest('a')) {
      event.stopPropagation()
      const link = getClickedLink(event)

      if (link) {
        event.preventDefault()
        onOpenLink({ ...link, fontSize, repo })
      }
    }
  }

  return (
    <Box
      dir='auto'
      sx={contentStyle}
      style={{ fontSize: `${fontSize}%` }}
      onClick={onClick}
      dangerouslySetInnerHTML={{ __html: html }} // sanitized by getResearchHtml
    />
  )
}

ResearchContent.propTypes = {
  /** in percent */
  fontSize: PropTypes.number,
  markdown: PropTypes.string.isRequired,
  /** called with a link to open in the floating card: { repo, path, type, caption, fontSize } */
  onOpenLink: PropTypes.func.isRequired,
  /** path of the file in the repo */
  path: PropTypes.string.isRequired,
  /** the repo that the file is in, see findResearchRepo */
  repo: PropTypes.object.isRequired,
}

ResearchContent.defaultProps = { fontSize: 100 }
