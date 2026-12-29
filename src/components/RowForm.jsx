import React from 'react'
import PropTypes from 'prop-types'
import { Box } from '@mui/material'
import { AddRowForm } from 'uw-scripture-tsv'
import { getOrigFontSize, ORIG_FONT_FAMILY } from '@utils/origQuoteHelpers'

/**
 * AddRowForm with the original-language quote in a larger, original-language font. Used by the Add Row and
 * Edit Row dialogs, so the quote looks the same in both. Takes the props of AddRowForm.
 */
export default function RowForm({ originalLanguageId, ...formProps }) {
  return (
    <Box
      sx={{
        // TRICKY - AddRowForm has no option to style a field, but it puts only a field with an adornment (the
        // quote) in a Box. The height and padding keep the field's usual size, also when the styles of MUI v4,
        // which has the same class names, are loaded last.
        '& > .MuiBox-root .MuiInputBase-root .MuiInputBase-input': {
          fontFamily: ORIG_FONT_FAMILY,
          fontSize: getOrigFontSize(originalLanguageId),
          height: '1.4375em',
          py: 'calc((56px - 1.4375em) / 2)',
          px: '14px',
        },
      }}
    >
      <AddRowForm {...formProps} />
    </Box>
  )
}

RowForm.propTypes = {
  /** 'hbo' or 'el-x-koine' */
  originalLanguageId: PropTypes.string,
}
