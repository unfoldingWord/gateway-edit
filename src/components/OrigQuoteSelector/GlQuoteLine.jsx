import React from 'react'
import PropTypes from 'prop-types'
import { translate } from '@utils/lexiconHelpers'

/**
 * read-only line in the add/edit row dialogs showing the row's GL Quote, which is changed in the quote
 * selector (it is not a TSV column: it is saved with the row for GL quote suggestions)
 */
export default function GlQuoteLine({ glQuote = '', isChanged = false }) {
  const text = glQuote.trim()
  return (
    <div
      data-cy="gl-quote-line"
      style={{
        padding: '4px 0 8px', fontSize: '0.875rem', color: '#231F20',
      }}
    >
      <span style={{ fontWeight: 600, marginRight: 8 }}>{translate('quote_select.gl_quote')}:</span>
      {text
        ? <span>{text}</span>
        : <span style={{ fontStyle: 'italic', color: '#757575' }}>{translate('quote_select.gl_quote_none')}</span>}
      {isChanged && (
        <span style={{ marginLeft: 8, fontSize: '0.75rem', color: '#E59D33' }}>
          ({translate('quote_select.gl_quote_changed')})
        </span>
      )}
    </div>
  )
}

GlQuoteLine.propTypes = {
  /** the row's current GL Quote */
  glQuote: PropTypes.string,
  /** it differs from the GL Quote the dialog started with */
  isChanged: PropTypes.bool,
}
