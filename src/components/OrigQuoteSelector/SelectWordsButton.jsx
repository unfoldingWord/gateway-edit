import React from 'react'
import PropTypes from 'prop-types'
import { IconButton, Tooltip } from '@mui/material'
import { RxLink2 as SelectWordsIcon } from 'react-icons/rx'
import { translate } from '@utils/lexiconHelpers'

/**
 * Button beside a quote field (tWL OrigWords, tN Quote) that opens the quote
 * selector. It is disabled until the original-language verse is loaded.
 */
export default function SelectWordsButton({
  isVerseLoaded,
  isSelectorOpen = false,
  onClick,
}) {
  return (
    <Tooltip title={translate(isVerseLoaded ? 'quote_select.button_hint' : 'quote_select.verse_not_loaded')}>
      {/* span so the tooltip works while the button is disabled */}
      <span>
        <IconButton
          aria-label={translate('quote_select.button_label')}
          onClick={onClick}
          disabled={!isVerseLoaded}
          color={isSelectorOpen ? 'primary' : 'default'}
        >
          <SelectWordsIcon />
        </IconButton>
      </span>
    </Tooltip>
  )
}

SelectWordsButton.propTypes = {
  /** false while the original-language verse isn't loaded (or there is none) */
  isVerseLoaded: PropTypes.bool,
  /** highlights the button while the selector is open */
  isSelectorOpen: PropTypes.bool,
  onClick: PropTypes.func.isRequired,
}
