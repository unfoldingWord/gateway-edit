import React, { useEffect, useRef, useState } from 'react'
import PropTypes from 'prop-types'
import { Box, Button, Typography } from '@mui/material'
import { addWordRange, toggleWord } from '@utils/origQuoteHelpers'
import { translate } from '@utils/lexiconHelpers'
import WordLexiconTooltip from './WordLexiconTooltip'

const SELECTED_BACKGROUND = 'rgba(49, 173, 227, 0.35)' // Inspire #31ADE3
const PREVIEW_BACKGROUND = 'rgba(112, 201, 204, 0.45)' // Cultivate #70C9CC

/**
 * Shows the words of an original-language verse and lets the user select a
 * quote: click a word to add or remove it, or drag across words to add them
 * all. The selection is controlled by the parent.
 */
export default function QuoteSelectionArea({
  segments,
  selection,
  onSelectionChange,
  isRtl = false,
  matched = true,
  fontSize = '1.25rem',
  getLexiconData,
  reference,
  quoteColumn = 'OrigWords',
  previewSelection,
}) {
  const [drag, setDrag] = useState(null) // { from, to } word indexes while dragging
  const dragRef = useRef(null)
  dragRef.current = drag
  const selectionRef = useRef(selection)
  selectionRef.current = selection
  const onSelectionChangeRef = useRef(onSelectionChange)
  onSelectionChangeRef.current = onSelectionChange

  // finish a drag wherever the pointer is released
  useEffect(() => {
    if (!drag) {
      return undefined
    }

    const onPointerUp = () => {
      const { from, to } = dragRef.current || {}
      setDrag(null)
      if (from === undefined) {
        return
      }
      const newSelection = from === to
        ? toggleWord(selectionRef.current, from)
        : addWordRange(selectionRef.current, from, to)
      onSelectionChangeRef.current(newSelection)
    }

    window.addEventListener('pointerup', onPointerUp)
    return () => window.removeEventListener('pointerup', onPointerUp)
  }, [!!drag]) // eslint-disable-line react-hooks/exhaustive-deps

  const isSelected = (wordIndex) => selection.includes(wordIndex)

  const isInDrag = (wordIndex) => drag &&
    wordIndex >= Math.min(drag.from, drag.to) &&
    wordIndex <= Math.max(drag.from, drag.to)

  const getWordBackground = (wordIndex) => {
    if (isInDrag(wordIndex) || previewSelection?.includes(wordIndex)) {
      return PREVIEW_BACKGROUND
    }
    return isSelected(wordIndex) ? SELECTED_BACKGROUND : 'transparent'
  }

  // the text between two highlighted words is highlighted too, so a phrase reads as one
  const getTextBackground = (index) => {
    const before = segments[index - 1]
    const after = segments[index + 1]
    if (before?.type !== 'word' || after?.type !== 'word') {
      return 'transparent'
    }
    const left = getWordBackground(before.wordIndex)
    return left !== 'transparent' && left === getWordBackground(after.wordIndex) ? left : 'transparent'
  }

  const onWordPointerDown = (e, wordIndex) => {
    if (e.button !== 0) {
      return
    }
    e.preventDefault()
    setDrag({ from: wordIndex, to: wordIndex })
  }

  const onWordPointerEnter = (wordIndex) => {
    if (dragRef.current) {
      setDrag({ ...dragRef.current, to: wordIndex })
    }
  }

  const onWordKeyDown = (e, wordIndex) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onSelectionChange(toggleWord(selection, wordIndex))
    }
  }

  return (
    <Box>
      <Box sx={{
        display: 'flex', alignItems: 'center', gap: 1, my: 1,
      }}>
        <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }}>
          {translate('quote_select.instructions')}
          {getLexiconData ? ` ${translate('quote_select.lexicon_hint')}` : ''}
        </Typography>
        <Button
          size="small"
          variant="outlined"
          onClick={() => onSelectionChange([])}
          disabled={!selection.length}
        >
          {translate('quote_select.clear')}
        </Button>
      </Box>
      {!matched && (
        <Typography variant="body2" color="error" sx={{ mb: 1 }} role="status">
          {translate('quote_select.not_found', { column: quoteColumn })}
        </Typography>
      )}
      <Box
        dir={isRtl ? 'rtl' : 'ltr'}
        sx={{
          fontSize,
          lineHeight: 2,
          userSelect: 'none',
          touchAction: 'none',
          py: 1,
        }}
      >
        {segments.map((segment, index) => {
          if (segment.type !== 'word') {
            return (
              <span key={`t${index}`} style={{ backgroundColor: getTextBackground(index) }}>
                {segment.text}
              </span>
            )
          }
          const { wordIndex } = segment
          return (
            <WordLexiconTooltip
              key={`w${wordIndex}`}
              wordObject={segment.wordObject}
              getLexiconData={getLexiconData}
              reference={reference}
              disabled={!!drag}
            >
              <span
                role="checkbox"
                aria-checked={isSelected(wordIndex)}
                tabIndex={0}
                data-word-index={wordIndex}
                onPointerDown={e => onWordPointerDown(e, wordIndex)}
                onPointerEnter={() => onWordPointerEnter(wordIndex)}
                onKeyDown={e => onWordKeyDown(e, wordIndex)}
                style={{
                  backgroundColor: getWordBackground(wordIndex),
                  borderRadius: 3,
                  cursor: 'pointer',
                }}
              >
                {segment.text}
              </span>
            </WordLexiconTooltip>
          )
        })}
      </Box>
    </Box>
  )
}

QuoteSelectionArea.propTypes = {
  /** from verseObjectsToSegments */
  segments: PropTypes.array.isRequired,
  /** selected word indexes */
  selection: PropTypes.arrayOf(PropTypes.number).isRequired,
  /** called with the new selection */
  onSelectionChange: PropTypes.func.isRequired,
  /** true for Hebrew */
  isRtl: PropTypes.bool,
  /** false if the current quote text is not in the verse */
  matched: PropTypes.bool,
  fontSize: PropTypes.string,
  /** optional: shows each word's lexicon entry on hover (see useLexicon) */
  getLexiconData: PropTypes.func,
  /** the verse shown, such as `3:14` or `3:14-15` */
  reference: PropTypes.string,
  /** name of the quote column (OrigWords for tWL, Quote for tN), used in messages */
  quoteColumn: PropTypes.string,
  /** word indexes to show as a preview, e.g. while hovering a suggestion */
  previewSelection: PropTypes.arrayOf(PropTypes.number),
}
