import React from 'react'
import PropTypes from 'prop-types'
import {
  Box, Button, LinearProgress, TextField, Tooltip, Typography,
} from '@mui/material'
import { ORIG_FONT_FAMILY } from '@utils/origQuoteHelpers'
import { translate } from '@utils/lexiconHelpers'

/**
 * The GL Quote field, the Refresh Suggestions button and the list of suggestions, best first, each
 * with an APPLY button. It keeps no state: the dialog holds the GL Quote and the suggestions.
 */
export default function GlQuoteSuggestions({
  glQuote = '',
  onGlQuoteChange,
  status = 'ready',
  onRefresh,
  suggestions,
  isStale = false,
  appliedIndex = -1,
  onApply,
  onPreview,
  isRtl = false,
}) {
  const hasQuote = !!glQuote.trim()
  const isReady = status === 'ready'
  const canRefresh = hasQuote && isReady

  let refreshHint = translate('quote_select.refresh_hint')
  if (!hasQuote) {
    refreshHint = translate('quote_select.refresh_needs_quote')
  } else if (status === 'loading' || status === 'idle') {
    refreshHint = translate('quote_select.history_loading')
  } else if (status === 'error') {
    refreshHint = translate('quote_select.history_error')
  }

  return (
    // mt: room for the GL Quote field's label, which sits above the field and was clipped
    <Box sx={{ mt: '10px', mb: 1 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <TextField
          label={translate('quote_select.gl_quote')}
          placeholder={translate('quote_select.gl_quote_hint')}
          value={glQuote}
          onChange={e => onGlQuoteChange(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && canRefresh) {
              e.preventDefault()
              onRefresh()
            }
          }}
          size="small"
          fullWidth
          inputProps={{ 'aria-label': translate('quote_select.gl_quote') }}
        />
        <Tooltip title={refreshHint}>
          {/* span so the tooltip works while the button is disabled */}
          <span>
            <Button
              variant="contained"
              size="small"
              onClick={onRefresh}
              disabled={!canRefresh}
              sx={{ whiteSpace: 'nowrap' }}
            >
              {translate('quote_select.refresh_suggestions')}
            </Button>
          </span>
        </Tooltip>
      </Box>
      {status === 'loading' && hasQuote && <LinearProgress sx={{ mt: 0.5 }} />}
      {suggestions && (
        <Box sx={{ mt: 1 }}>
          {isStale && (
            <Typography variant="caption" color="text.secondary" component="div" role="status">
              {translate('quote_select.suggestions_stale')}
            </Typography>
          )}
          {!suggestions.length && (
            <Typography variant="body2" color="text.secondary" role="status">
              {translate('quote_select.no_suggestions')}
            </Typography>
          )}
          <Box
            component="ol"
            sx={{
              listStyle: 'none', p: 0, m: 0, maxHeight: 180, overflowY: 'auto', opacity: isStale ? 0.5 : 1,
            }}
            onMouseLeave={() => onPreview(null)}
          >
            {suggestions.map((suggestion, index) => {
              const isApplied = index === appliedIndex
              const percent = Math.round(suggestion.confidence * 100)
              const kind = suggestion.kinds.includes('aligned') ? 'quote_select.kind_aligned' : 'quote_select.kind_history'
              return (
                <Box
                  component="li"
                  key={suggestion.selection.join(',')}
                  onMouseEnter={() => onPreview(suggestion.selection)}
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1,
                    py: 0.25,
                    px: 0.5,
                    borderRadius: 1,
                    backgroundColor: isApplied ? 'rgba(49, 173, 227, 0.12)' : 'transparent', // Inspire
                    '&:hover': { backgroundColor: 'rgba(112, 201, 204, 0.2)' }, // Cultivate
                  }}
                >
                  <Tooltip title={translate('quote_select.confidence', { percent })}>
                    <Box
                      aria-label={translate('quote_select.confidence', { percent })}
                      sx={{
                        width: 40, height: 6, borderRadius: 3, flexShrink: 0, backgroundColor: 'action.hover', overflow: 'hidden',
                      }}
                    >
                      <Box sx={{ width: `${percent}%`, height: '100%', backgroundColor: '#31ADE3' }} />
                    </Box>
                  </Tooltip>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    {/* TRICKY - MUI v4 has the same MuiTypography classes, with their own font and margin; && overrides them */}
                    <Typography
                      component="span"
                      dir={isRtl ? 'rtl' : 'ltr'}
                      sx={{ '&&': { fontFamily: ORIG_FONT_FAMILY, fontSize: '1.05rem' } }}
                    >
                      {suggestion.quote.OrigWords}
                    </Typography>
                    <Typography component="span" variant="caption" color="text.secondary" sx={{ '&&': { ml: 3 } }}>
                      {suggestion.quote.Occurrence !== '1'
                        ? `${translate('quote_select.occurrence', { occurrence: suggestion.quote.Occurrence })} · `
                        : ''}
                      {translate(kind)}
                    </Typography>
                  </Box>
                  <Tooltip title={translate('quote_select.apply_hint')}>
                    <span>
                      <Button
                        size="small"
                        variant={isApplied ? 'text' : 'outlined'}
                        onClick={() => onApply(suggestion)}
                        disabled={isApplied}
                      >
                        {translate(isApplied ? 'quote_select.applied' : 'quote_select.apply')}
                      </Button>
                    </span>
                  </Tooltip>
                </Box>
              )
            })}
          </Box>
        </Box>
      )}
    </Box>
  )
}

GlQuoteSuggestions.propTypes = {
  glQuote: PropTypes.string,
  onGlQuoteChange: PropTypes.func.isRequired,
  /** of the alignment history: 'idle'|'loading'|'ready'|'error' */
  status: PropTypes.string,
  onRefresh: PropTypes.func.isRequired,
  /** null until suggestions are made; else { selection, confidence, kinds, quote: { OrigWords, Occurrence } }, best first */
  suggestions: PropTypes.array,
  /** the GL Quote changed since the suggestions were made */
  isStale: PropTypes.bool,
  /** index of the suggestion that is the current selection, or -1 */
  appliedIndex: PropTypes.number,
  onApply: PropTypes.func.isRequired,
  /** called with a suggestion's selection while it is hovered, and null after */
  onPreview: PropTypes.func.isRequired,
  isRtl: PropTypes.bool,
}
