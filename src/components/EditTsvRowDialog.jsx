import React, { useEffect, useMemo, useState } from 'react'
import PropTypes from 'prop-types'
import { Button } from '@mui/material'
import { AddRowForm, ModelessDialog } from 'scripture-tsv'
import { QuoteSelectionDialog, SelectWordsButton } from '@components/OrigQuoteSelector'
import FieldCheckText, { getOrigQuoteHelperTexts, getTnQuoteHelperTexts } from '@components/FieldCheckText'
import { checkTags } from '@utils/twLinkHelpers'
import useTwLinkCheck from '@hooks/useTwLinkCheck'
import usePrefillGlQuote from '@hooks/usePrefillGlQuote'
import { translate } from '@utils/lexiconHelpers'
import { verseObjectsToSegments } from '@utils/origQuoteHelpers'

// columns that identify the row and are not edited here
const READ_ONLY_COLUMNS = ['Reference', 'ID']
// values the app adds to loaded rows, which are not TSV columns
const NOT_COLUMNS = ['glQuote', 'markdown', 'filePath', 'fetchResponse']

/**
 * the columns of a TSV row that the form edits
 * @param {object} row
 * @return {object}
 */
function getEditableValues(row) {
  return Object.fromEntries(
    Object.entries(row || {})
      .filter(([column]) => !READ_ONLY_COLUMNS.includes(column) && !NOT_COLUMNS.includes(column) && !column.startsWith('_'))
      .map(([column, value]) => [column, value ?? '']),
  )
}

/**
 * Modeless dialog for editing an existing TSV row. Changes are kept in the
 * dialog until Save, which calls onSave with the changed columns; Cancel
 * throws them away. When the row has a quote column (tWL OrigWords, tN Quote) and the
 * original-language verse is loaded, the quote and Occurrence can also be picked with
 * the quote selector.
 */
export default function EditTsvRowDialog({
  open,
  row,
  title,
  onClose,
  onSave,
  columnsFilterOptions = {},
  initialPosition,
  initialSize,
  onBoundsChange,
  origVerseObjects,
  originalLanguageId,
  getLexiconData,
  quoteSelectorTitle,
  quoteSelectorPosition,
  quoteSelectorSize,
  onQuoteSelectorBoundsChange,
  twArticleConfig,
  origSegments = [],
  quoteColumn = 'OrigWords',
  glQuoteHistory,
  reference,
  initialGlQuote = '',
}) {
  const [values, setValues] = useState({})
  const [isQuoteSelectorOpen, setIsQuoteSelectorOpen] = useState(false)
  // GL Quote typed in the quote selector, for suggestions; saved with the row as a selection the user made
  const [glQuote, setGlQuote] = useState('')

  // start from the row's current values each time the dialog opens or another row is edited
  useEffect(() => {
    if (open) {
      setValues(getEditableValues(row))
      setGlQuote('')
    } else {
      setIsQuoteSelectorOpen(false)
    }
  }, [open, row?.ID]) // eslint-disable-line react-hooks/exhaustive-deps

  const verseSegments = useMemo(() => verseObjectsToSegments(origVerseObjects), [origVerseObjects])

  // when the dialog opens, start the GL Quote with initialGlQuote (tWL: the GL Quote the list shows),
  // or else the literal-bible text aligned to the row's quote (read from the row itself: the form values
  // are set after this render); tried again until the literal bible has loaded, unless the user changes it
  const onGlQuoteChange = usePrefillGlQuote({
    open: open && !!glQuoteHistory && quoteColumn in (row || {}),
    resetKey: row?.ID,
    glQuote,
    setGlQuote,
    getCandidate: () => initialGlQuote ||
      glQuoteHistory?.getGlQuote(row?.[quoteColumn], row?.Occurrence, verseSegments, reference),
  })
  const openQuoteSelector = () => setIsQuoteSelectorOpen(true)

  const save = () => {
    if (glQuoteHistory && glQuote.trim()) {
      glQuoteHistory.saveSelection(glQuote, values[quoteColumn], values.Occurrence, origVerseObjects)
    }
    onSave(values)
  }

  const changeValue = (column, value) => {
    setValues(prev => (prev[column] === value ? prev : { ...prev, [column]: value }))
  }

  const isOrigVerseLoaded = !!origVerseObjects?.length
  const canSelectOrigWords = quoteColumn in values

  const fieldAdornments = canSelectOrigWords
    ? {
      [quoteColumn]: (
        <SelectWordsButton
          isVerseLoaded={isOrigVerseLoaded}
          isSelectorOpen={isQuoteSelectorOpen}
          onClick={() => openQuoteSelector()}
        />
      ),
    }
    : undefined

  // warn when TWLink is malformed or its tW article doesn't exist, or Tags don't fit
  const hasTwLink = 'TWLink' in values && !!twArticleConfig
  const twLinkCheck = useTwLinkCheck(values.TWLink, twArticleConfig, open && hasTwLink)

  const getHelperTexts = () => {
    if (quoteColumn === 'Quote') { // tN: the Reference is needed for intro notes
      return getTnQuoteHelperTexts({ ...values, Reference: row?.Reference }, origSegments)
    }
    if (hasTwLink) {
      return {
        TWLink: <FieldCheckText check={twLinkCheck} />,
        Tags: <FieldCheckText check={checkTags(values.Tags, values.TWLink)} />,
        ...getOrigQuoteHelperTexts(values, origSegments),
      }
    }
    return undefined
  }

  const isChanged = Object.entries(values).some(([column, value]) => (row?.[column] ?? '') !== value)

  return (
    <>
      <ModelessDialog
        title={title || translate('edit_row.title')}
        open={open}
        onClose={onClose}
        initialPosition={initialPosition}
        initialSize={initialSize}
        onBoundsChange={onBoundsChange}
        idPrefix="edit-tsv-dialog"
        actions={(
          <>
            <Button onClick={onClose} color="error">{translate('cancel')}</Button>
            <Button onClick={save} color="primary" disabled={!isChanged}>{translate('save')}</Button>
          </>
        )}
      >
        <AddRowForm
          newRow={values}
          changeRowValue={changeValue}
          columnsFilterOptions={columnsFilterOptions}
          fieldAdornments={fieldAdornments}
          fieldHelperTexts={getHelperTexts()}
        />
      </ModelessDialog>
      {canSelectOrigWords && (
        <QuoteSelectionDialog
          open={open && isQuoteSelectorOpen && isOrigVerseLoaded}
          onClose={() => setIsQuoteSelectorOpen(false)}
          title={quoteSelectorTitle}
          verseObjects={origVerseObjects}
          originalLanguageId={originalLanguageId}
          quoteColumn={quoteColumn}
          origWords={values[quoteColumn]}
          occurrence={values.Occurrence || '1'}
          onChange={changes => Object.entries(changes)
            .forEach(([column, value]) => changeValue(column === 'OrigWords' ? quoteColumn : column, value))}
          initialPosition={quoteSelectorPosition}
          initialSize={quoteSelectorSize}
          onBoundsChange={onQuoteSelectorBoundsChange}
          getLexiconData={getLexiconData}
          glQuote={glQuote}
          onGlQuoteChange={glQuoteHistory ? onGlQuoteChange : undefined}
          getSuggestions={glQuoteHistory
            ? (quote, segments) => glQuoteHistory.getSuggestions(quote, segments, reference)
            : undefined}
          suggestionsStatus={glQuoteHistory?.status}
        />
      )}
    </>
  )
}

EditTsvRowDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  /** the TSV row being edited */
  row: PropTypes.object,
  title: PropTypes.string,
  onClose: PropTypes.func.isRequired,
  /** called with the edited columns (all but Reference and ID) */
  onSave: PropTypes.func.isRequired,
  /** suggestions for columns, as from useAddTsv */
  columnsFilterOptions: PropTypes.object,
  initialPosition: PropTypes.object,
  initialSize: PropTypes.object,
  onBoundsChange: PropTypes.func,
  /** verseObjects of the original-language verse, for the quote selector */
  origVerseObjects: PropTypes.array,
  /** 'hbo' or 'el-x-koine' */
  originalLanguageId: PropTypes.string,
  getLexiconData: PropTypes.func,
  quoteSelectorTitle: PropTypes.string,
  quoteSelectorPosition: PropTypes.object,
  quoteSelectorSize: PropTypes.object,
  onQuoteSelectorBoundsChange: PropTypes.func,
  /** where to look for tW articles, to check TWLink: { server, owner, languageId, ref, token } */
  twArticleConfig: PropTypes.object,
  /** the original-language verse from verseObjectsToSegments, to check the quote and Occurrence */
  origSegments: PropTypes.array,
  /** the row's quote column: OrigWords (tWL) or Quote (tN) */
  quoteColumn: PropTypes.string,
  /** GL quote suggestions in the quote selector, from useGlQuoteHistory */
  glQuoteHistory: PropTypes.object,
  /** the row's Reference, e.g. 1:3, for the literal-bible verse */
  reference: PropTypes.string,
  /** GL Quote to start with (tWL: the GL Quote the list shows for the row); without it, the
   * literal-bible text aligned to the row's quote is used */
  initialGlQuote: PropTypes.string,
}
