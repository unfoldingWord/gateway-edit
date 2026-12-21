import React, { useMemo } from 'react'
import PropTypes from 'prop-types'
import { ModelessDialog } from 'scripture-tsv'
import {
  quoteToSelection,
  selectionToQuote,
  verseObjectsToSegments,
} from '@utils/origQuoteHelpers'
import { translate } from '@utils/lexiconHelpers'
import QuoteSelectionArea from './QuoteSelectionArea'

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
}) {
  const segments = useMemo(() => verseObjectsToSegments(verseObjects), [verseObjects])

  const { selection, matched } = useMemo(
    () => quoteToSelection(origWords, occurrence, segments),
    [origWords, occurrence, segments],
  )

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
      <QuoteSelectionArea
        segments={segments}
        selection={selection}
        onSelectionChange={onSelectionChange}
        isRtl={originalLanguageId === 'hbo'}
        matched={matched}
        fontSize={originalLanguageId === 'hbo' ? '1.6rem' : '1.25rem'}
        getLexiconData={getLexiconData}
        quoteColumn={quoteColumn}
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
}
