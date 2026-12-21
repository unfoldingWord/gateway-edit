import React from 'react'
import PropTypes from 'prop-types'
import { Box } from '@mui/material'
import { checkOrigQuote } from '@utils/origQuoteHelpers'

/**
 * Text shown under a form field with the result of a check, such as
 * useTwLinkCheck or checkTags: a warning when the value has a problem.
 * Nothing is shown while checking or when it's fine.
 * Inline elements only, since form helper text is rendered inside a <p>.
 */
export default function FieldCheckText({ check }) {
  const { status, message } = check || {}

  if (status === 'invalid' || status === 'missing') {
    return (
      <Box component="span" role="status" sx={{ color: 'warning.dark' }}>
        ⚠ {message}
      </Box>
    )
  }

  if (status === 'unknown' && message) {
    return <Box component="span" sx={{ color: 'text.secondary' }}>{message}</Box>
  }

  return null
}

FieldCheckText.propTypes = {
  /** { status, message }: 'invalid' and 'missing' are warnings, 'unknown' a note */
  check: PropTypes.shape({
    status: PropTypes.string,
    message: PropTypes.string,
  }),
}

/**
 * helper texts for the OrigWords and Occurrence fields of a tWL row, for AddRowForm's
 * fieldHelperTexts. Only columns the row has are included.
 * @param {object} row - with OrigWords and Occurrence
 * @param {object[]} segments - the original-language verse, from verseObjectsToSegments
 * @return {object}
 */
export function getOrigQuoteHelperTexts(row, segments) {
  if (!row || !('OrigWords' in row)) {
    return {}
  }
  const check = checkOrigQuote(row.OrigWords, row.Occurrence, segments)
  const helperTexts = { OrigWords: <FieldCheckText check={check.origWords} /> }
  if ('Occurrence' in row) {
    helperTexts.Occurrence = <FieldCheckText check={check.occurrence} />
  }
  return helperTexts
}
