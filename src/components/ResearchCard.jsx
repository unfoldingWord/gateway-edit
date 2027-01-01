import React, { useEffect, useState } from 'react'
import PropTypes from 'prop-types'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import IconButton from '@mui/material/IconButton'
import Typography from '@mui/material/Typography'
import ShortTextIcon from '@mui/icons-material/ShortTextOutlined'
import SubjectIcon from '@mui/icons-material/SubjectOutlined'
import { Card } from 'translation-helps-rcl'
import ResearchContent from '@components/ResearchContent'
import { RESEARCH_DEFAULT_LANGUAGE } from '@common/constants'
import useResearch from '@hooks/useResearch'
import { getResearchCardStorageKeys } from '@utils/addedScriptureCards'

const [CHAPTER_VIEW_KEY, FONT_SIZE_KEY] = getResearchCardStorageKeys()

/**
 * Read-only card that shows background research for the current verse, or a summary of it for the chapter
 * (plans/add-research-card.md).
 */
export default function ResearchCard({
  bookId,
  chapter,
  classes,
  id,
  languageId,
  onMinimize,
  onOpenLink,
  onRemoveCard,
  owner,
  title,
  translate,
  useUserLocalStorage,
  verse,
}) {
  const [isChapterView, setIsChapterView] = useUserLocalStorage(CHAPTER_VIEW_KEY, false)
  const [fontSize, setFontSize] = useUserLocalStorage(FONT_SIZE_KEY, 100)
  const {
    hasEnglish, markdown, path, repo, retry, showEnglish, status,
  } = useResearch({
    owner, languageId, bookId, chapter, verse, isChapterView,
  })
  const [fileCount, setFileCount] = useState(0) // Card scrolls to the top when its itemIndex changes

  useEffect(() => {
    setFileCount(count => count + 1)
  }, [path])

  const isEnglishFallback = repo?.languageId === RESEARCH_DEFAULT_LANGUAGE && languageId !== RESEARCH_DEFAULT_LANGUAGE
  const viewButtonText = translate(isChapterView ? 'card.verse_view' : 'research.chapter_view')

  const onRenderToolbar = ({ items }) => [
    ...items,
    <IconButton
      key='chapter-view-button'
      id={`chapter_view_button_${id}`}
      title={viewButtonText}
      aria-label={viewButtonText}
      onClick={() => setIsChapterView(!isChapterView)}
    >
      {isChapterView ? <ShortTextIcon htmlColor='#000' /> : <SubjectIcon htmlColor='#000' />}
    </IconButton>,
  ]

  return (
    <Card
      id={id}
      title={title}
      classes={classes}
      disableFilters
      disableNavigation
      hideMarkdownToggle
      itemIndex={fileCount}
      fontSize={fontSize}
      setFontSize={setFontSize}
      labels={{ minimize: translate('card.minimize'), remove: translate('card.remove') }}
      onMinimize={onMinimize ? () => onMinimize(id, title) : null}
      onRemoveCard={() => onRemoveCard(id, title)}
      onRenderToolbar={onRenderToolbar}
    >
      <Box id={`${id}_content`} sx={{ padding: '0 0.5em 0.5em' }}>
        {repo && (
          <Typography variant='caption' component='p' color='text.secondary'>
            {translate(isEnglishFallback ? 'research.source_english' : 'research.source', { repo: `${repo.owner}/${repo.repo}` })}
          </Typography>
        )}
        {status === 'loading' && (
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
        {status === 'missing' && (
          <Box sx={{ padding: '1em 0' }}>
            <p>{translate(isChapterView ? 'research.missing_chapter' : 'research.missing_verse')}</p>
            {hasEnglish && <Button onClick={showEnglish}>{translate('research.show_english')}</Button>}
            {!isChapterView && (
              <Button onClick={() => setIsChapterView(true)}>{translate('research.chapter_view')}</Button>
            )}
          </Box>
        )}
        {status === 'ready' && (
          <ResearchContent fontSize={fontSize} markdown={markdown} onOpenLink={onOpenLink} path={path} repo={repo} />
        )}
      </Box>
    </Card>
  )
}

ResearchCard.propTypes = {
  bookId: PropTypes.string.isRequired,
  chapter: PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired,
  classes: PropTypes.object,
  id: PropTypes.string.isRequired,
  /** current gateway language */
  languageId: PropTypes.string.isRequired,
  /** (id, title) => void */
  onMinimize: PropTypes.func,
  /** opens a link in the floating card, see useResearchLinks */
  onOpenLink: PropTypes.func.isRequired,
  /** (id, title) => void */
  onRemoveCard: PropTypes.func.isRequired,
  /** current organization */
  owner: PropTypes.string.isRequired,
  title: PropTypes.string.isRequired,
  translate: PropTypes.func.isRequired,
  useUserLocalStorage: PropTypes.func.isRequired,
  verse: PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired,
}
