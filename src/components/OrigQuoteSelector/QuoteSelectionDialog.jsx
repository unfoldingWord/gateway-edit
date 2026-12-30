import React, {
  useEffect, useMemo, useRef, useState,
} from 'react'
import PropTypes from 'prop-types'
import { ModelessDialog } from 'uw-scripture-tsv'
import {
  quoteToSelection,
  selectionToQuote,
  verseObjectsToSegments,
  getOrigFontSize,
} from '@utils/origQuoteHelpers'
import { translate } from '@utils/lexiconHelpers'
import QuoteSelectionArea from './QuoteSelectionArea'
import GlQuoteSuggestions from './GlQuoteSuggestions'

const DEFAULT_SIZE = { width: 520 }

/**
 * Modeless dialog for picking the tWL OrigWords/Occurrence from the
 * original-language verse. It keeps no selection of its own: the selection is
 * worked out from origWords/occurrence, and every change is written straight
 * back through onChange, so it stays in step with the Add Row form both ways.
 */
export default function QuoteSelectionDialog({
  open,
  onClose,
  title,
  quoteColumn = 'OrigWords',
  verseObjects,
  originalLanguageId,
  origWords = '',
  occurrence = '1',
  onChange,
  initialPosition,
  initialSize,
  onBoundsChange,
  getLexiconData,
  reference,
  glQuote = '',
  onGlQuoteChange,
  getSuggestions,
  suggestionsStatus = 'ready',
}) {
  const segments = useMemo(() => verseObjectsToSegments(verseObjects), [verseObjects])

  const { selection, matched } = useMemo(
    () => quoteToSelection(origWords, occurrence, segments),
    [origWords, occurrence, segments],
  )

  // suggestions for the GL Quote, made on Refresh Suggestions, or on opening with no original words
  // (null until then)
  const [suggestions, setSuggestions] = useState(null)
  const [suggestedFor, setSuggestedFor] = useState('')
  const [previewSelection, setPreviewSelection] = useState(null)
  const hasSuggestions = !!(onGlQuoteChange && getSuggestions)

  // another verse: the suggestions were for the old one
  useEffect(() => {
    setSuggestions(null)
    setSuggestedFor('')
    setPreviewSelection(null)
  }, [segments])

  const onSelectionChange = (newSelection) => {
    const quote = selectionToQuote(newSelection, segments)
    const changes = {}
    if (quote.OrigWords !== origWords) {
      changes.OrigWords = quote.OrigWords
    }
    if (quote.Occurrence !== String(occurrence)) {
      changes.Occurrence = quote.Occurrence
    }
    if (Object.keys(changes).length) {
      onChange(changes)
    }
  }

  /** makes the suggestions for the GL Quote and selects the best one, replacing the selection */
  const refreshSuggestions = () => {
    const quote = glQuote.trim()
    if (!quote || !getSuggestions) {
      return
    }
    const list = getSuggestions(quote, segments)
      .map(suggestion => ({ ...suggestion, quote: selectionToQuote(suggestion.selection, segments) }))
    setSuggestions(list)
    setSuggestedFor(quote)
    setPreviewSelection(null)
    if (list.length) {
      onSelectionChange(list[0].selection)
    }
  }

  // opened with a GL Quote but no original words: make the suggestions without waiting for Refresh.
  // The alignment history may still be loading then, so this waits for it, but gives up if the user
  // changes the GL Quote or selects words meanwhile
  const autoSuggestQuoteRef = useRef('')
  useEffect(() => {
    autoSuggestQuoteRef.current = open && hasSuggestions ? glQuote.trim() : ''
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!autoSuggestQuoteRef.current) {
      return
    }
    if (origWords?.trim() || glQuote.trim() !== autoSuggestQuoteRef.current) {
      autoSuggestQuoteRef.current = ''
    } else if (suggestionsStatus === 'ready' && segments.length) {
      autoSuggestQuoteRef.current = ''
      refreshSuggestions()
    }
  }, [open, origWords, glQuote, suggestionsStatus, segments]) // eslint-disable-line react-hooks/exhaustive-deps

  const selectionKey = selection.join(',')
  const appliedIndex = (suggestions || []).findIndex(suggestion => suggestion.selection.join(',') === selectionKey)

  return (
    <ModelessDialog
      title={title || translate('quote_select.title')}
      open={open}
      onClose={onClose}
      initialPosition={initialPosition}
      initialSize={initialSize || DEFAULT_SIZE}
      onBoundsChange={onBoundsChange}
      idPrefix="orig-quote-dialog"
    >
      {hasSuggestions && (
        <GlQuoteSuggestions
          glQuote={glQuote}
          onGlQuoteChange={onGlQuoteChange}
          status={suggestionsStatus}
          onRefresh={refreshSuggestions}
          suggestions={suggestions}
          isStale={!!suggestions && suggestedFor !== glQuote.trim()}
          appliedIndex={appliedIndex}
          onApply={suggestion => {
            setPreviewSelection(null)
            onSelectionChange(suggestion.selection)
          }}
          onPreview={setPreviewSelection}
          isRtl={originalLanguageId === 'hbo'}
        />
      )}
      <QuoteSelectionArea
        segments={segments}
        selection={selection}
        onSelectionChange={onSelectionChange}
        isRtl={originalLanguageId === 'hbo'}
        matched={matched}
        fontSize={getOrigFontSize(originalLanguageId)}
        getLexiconData={getLexiconData}
        reference={reference}
        quoteColumn={quoteColumn}
        previewSelection={previewSelection}
      />
    </ModelessDialog>
  )
}

QuoteSelectionDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  title: PropTypes.string,
  /** name of the quote column (OrigWords for tWL, Quote for tN), used in messages */
  quoteColumn: PropTypes.string,
  /** verseObjects of the original-language verse (or joined verses for a span) */
  verseObjects: PropTypes.array,
  /** 'hbo' or 'el-x-koine' */
  originalLanguageId: PropTypes.string,
  origWords: PropTypes.string,
  occurrence: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  /** called with the changed fields, e.g. { OrigWords, Occurrence } */
  onChange: PropTypes.func.isRequired,
  initialPosition: PropTypes.object,
  initialSize: PropTypes.object,
  onBoundsChange: PropTypes.func,
  /** optional: shows each word's lexicon entry on hover */
  getLexiconData: PropTypes.func,
  /** the verse shown, such as `3:14` or `3:14-15`, to show the sense that the lexicon lists for it */
  reference: PropTypes.string,
  /** the row's GL Quote, kept by the add/edit dialog: shown here and changed with onGlQuoteChange */
  glQuote: PropTypes.string,
  /** with getSuggestions: shows the GL Quote field and the suggestions */
  onGlQuoteChange: PropTypes.func,
  /** (glQuote, segments) => [{ selection, confidence, kinds }], best first */
  getSuggestions: PropTypes.func,
  /** of the alignment history: 'idle'|'loading'|'ready'|'error' */
  suggestionsStatus: PropTypes.string,
}
