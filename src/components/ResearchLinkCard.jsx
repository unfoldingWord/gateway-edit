import React, { useEffect, useRef, useState } from 'react'
import PropTypes from 'prop-types'
import Draggable from 'react-draggable'
import { Resizable } from 'react-resizable'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import IconButton from '@mui/material/IconButton'
import Paper from '@mui/material/Paper'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import CloseIcon from '@mui/icons-material/Close'
import DragIndicatorIcon from '@mui/icons-material/DragIndicator'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import ResearchContent from '@components/ResearchContent'
import useResearchFile from '@hooks/useResearchFile'
import useWindowDimensions from '@hooks/useWindowDimensions'
import {
  fitBox,
  getDefaultBox,
  MIN_HEIGHT,
  MIN_WIDTH,
} from '@utils/floatingBox'
import { getPageUrl, getRawUrl } from '@utils/researchHelpers'
import { getResearchTitle } from '@utils/researchLinks'

const Z_INDEX = 1050 // above the workspace, and below the menu (1200) and dialogs (1300)
const ID = 'research_link_card'

const handleStyle = {
  '& .react-resizable-handle': {
    position: 'absolute', right: 0, bottom: 0, width: 20, height: 20, cursor: 'se-resize', touchAction: 'none',
  },
  '& .react-resizable-handle::after': {
    content: '""',
    position: 'absolute',
    right: 4,
    bottom: 4,
    width: 7,
    height: 7,
    borderRight: '2px solid rgba(0, 0, 0, 0.4)',
    borderBottom: '2px solid rgba(0, 0, 0, 0.4)',
  },
}

/**
 * Floating card that shows what a link in the research points to. It can be dragged and resized, and the workspace stays
 * usable while it is open (plans/add-research-card.md).
 */
export default function ResearchLinkCard({
  canGoBack,
  link,
  onBack,
  onClose,
  onOpenLink,
  translate,
  useUserLocalStorage,
}) {
  const {
    caption, fontSize, path, repo, type,
  } = link
  const isImage = type === 'image'
  const windowSize = useWindowDimensions()
  const [savedBox, setSavedBox] = useUserLocalStorage('researchLinkCardBox', null)
  const [movingBox, setMovingBox] = useState(null) // while dragging or resizing
  const nodeRef = useRef(null)
  const { markdown, retry, status } = useResearchFile(repo, isImage ? null : path)
  // the saved box is kept as it was, so the card gets its size back if the window becomes larger again
  const box = fitBox(movingBox || savedBox || getDefaultBox(windowSize), windowSize)
  const fileName = path.split('/').pop()
  const title = isImage ? translate('research.image') : (getResearchTitle(markdown) || (status === 'loading' ? '' : fileName))

  useEffect(() => { // so that the keyboard and screen readers get to the new content
    nodeRef.current?.focus({ preventScroll: true })
  }, [link])

  function saveBox(newBox) {
    setMovingBox(null)
    setSavedBox(fitBox(newBox, windowSize))
  }

  function onKeyDown(event) {
    if (event.key === 'Escape') {
      event.stopPropagation()
      onClose()
    }
  }

  return (
    <Draggable
      nodeRef={nodeRef}
      handle={`#${ID}_title_bar`}
      cancel='a, button'
      position={{ x: box.x, y: box.y }}
      bounds={{
        left: 0, top: 0, right: windowSize.width - box.width, bottom: windowSize.height - box.height,
      }}
      onDrag={(event, { x, y }) => setMovingBox({ ...box, x, y })}
      onStop={(event, { x, y }) => saveBox({ ...box, x, y })}
    >
      <Box
        ref={nodeRef}
        id={ID}
        role='dialog'
        aria-labelledby={`${ID}_title`}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        sx={{
          position: 'fixed', top: 0, left: 0, zIndex: Z_INDEX, outline: 'none', ...handleStyle,
        }}
      >
        <Resizable
          width={box.width}
          height={box.height}
          minConstraints={[MIN_WIDTH, MIN_HEIGHT]}
          maxConstraints={[windowSize.width - box.x, windowSize.height - box.y]}
          onResize={(event, { size }) => setMovingBox({ ...box, ...size })}
          onResizeStop={(event, { size }) => saveBox({ ...box, ...size })}
        >
          <Paper
            elevation={8}
            style={{ width: box.width, height: box.height }}
            sx={{ position: 'relative', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
          >
            <Box
              id={`${ID}_title_bar`}
              sx={{
                display: 'flex', alignItems: 'center', cursor: 'move', borderBottom: '1px solid #ddd', touchAction: 'none', userSelect: 'none',
              }}
            >
              <DragIndicatorIcon htmlColor='#999' />
              {canGoBack && (
                <IconButton id={`${ID}_back`} title={translate('research.back')} aria-label={translate('research.back')} onClick={onBack}>
                  <ArrowBackIcon htmlColor='#000' />
                </IconButton>
              )}
              <Box
                id={`${ID}_title`}
                sx={{
                  flex: 1, fontWeight: 'bold', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                }}
              >
                {title}
              </Box>
              <IconButton
                id={`${ID}_new_tab`}
                component='a'
                href={getPageUrl(repo, path)}
                target='_blank'
                rel='noopener noreferrer'
                title={translate('research.new_tab')}
                aria-label={translate('research.new_tab')}
                onClick={event => event.stopPropagation()} // see ResearchContent
              >
                <OpenInNewIcon htmlColor='#000' />
              </IconButton>
              <IconButton id={`${ID}_close`} title={translate('research.close')} aria-label={translate('research.close')} onClick={onClose}>
                <CloseIcon htmlColor='#000' />
              </IconButton>
            </Box>
            {/* the key makes each page start at the top */}
            <Box key={`${repo.owner}/${repo.repo}/${path}`} id={`${ID}_content`} sx={{ flex: 1, overflow: 'auto', padding: '0.5em 1em 1em' }}>
              {isImage && (
                <figure style={{ margin: 0, fontSize: `${fontSize}%` }}>
                  <img src={getRawUrl(repo, path)} alt={caption} style={{ maxWidth: '100%', height: 'auto' }} />
                  <figcaption>{caption}</figcaption>
                </figure>
              )}
              {!isImage && status === 'loading' && (
                <Box role='status' aria-label={translate('research.loading')} sx={{ textAlign: 'center', padding: '2em' }}>
                  <CircularProgress />
                </Box>
              )}
              {status === 'error' && (
                <Alert
                  severity='error'
                  action={<Button color='inherit' size='small' onClick={retry}>{translate('research.retry')}</Button>}
                >
                  {translate('research.error')}
                </Alert>
              )}
              {status === 'missing' && <p>{translate('research.missing_page')}</p>}
              {status === 'ready' && (
                <ResearchContent fontSize={fontSize} markdown={markdown} onOpenLink={onOpenLink} path={path} repo={repo} />
              )}
            </Box>
          </Paper>
        </Resizable>
      </Box>
    </Draggable>
  )
}

ResearchLinkCard.propTypes = {
  canGoBack: PropTypes.bool,
  /** what to show, see useResearchLinks */
  link: PropTypes.object.isRequired,
  onBack: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
  /** called with the link that the user clicked */
  onOpenLink: PropTypes.func.isRequired,
  translate: PropTypes.func.isRequired,
  useUserLocalStorage: PropTypes.func.isRequired,
}
