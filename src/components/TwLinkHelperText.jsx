import React from 'react'
import PropTypes from 'prop-types'
import { Box } from '@mui/material'

/**
 * Text shown under the TWLink field: a warning when the link is malformed or
 * its tW article is missing. Nothing is shown while checking or when it's fine.
 * Inline elements only, since form helper text is rendered inside a <p>.
 */
export default function TwLinkHelperText({ check }) {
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

TwLinkHelperText.propTypes = {
  /** result of useTwLinkCheck */
  check: PropTypes.shape({
    status: PropTypes.string,
    message: PropTypes.string,
  }),
}
