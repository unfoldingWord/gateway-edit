import React, { useState } from 'react'
import PropTypes from 'prop-types'
import { Alert, Button } from '@mui/material'
import { ModelessDialog } from 'uw-scripture-tsv'
import { GlQuoteLine, QuoteSelectionDialog, SelectWordsButton } from '@components/OrigQuoteSelector'
import RowForm from '@components/RowForm'
import FieldCheckText, { getOrigQuoteHelperTexts, getTnQuoteHelperTexts } from '@components/FieldCheckText'
import { checkTags } from '@utils/twLinkHelpers'
import useTwLinkCheck from '@hooks/useTwLinkCheck'
import usePrefillGlQuote from '@hooks/usePrefillGlQuote'
import { translate } from '@utils/lexiconHelpers'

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
 * the quote selector. A row whose ID is blank, not valid or a duplicate gets a new ID (from
 * getNewId), which can be saved without any other change.
 */
export default function EditTsvRowDialog({
  open,
  row,
  rowIndex,
  getNewId,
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
  // the row's GL Quote: starts as initialGlQuote and follows the GL Quote in the quote selector; a change
  // enables Save, and it is passed to onSave
  const [glQuote, setGlQuote] = useState('')
  // replaces the row's ID when saved; null if its ID is fine. { id, message }
  const [newId, setNewId] = useState(null)

  // start from the row's current values each time the dialog opens or another row is edited.
  // TRICKY: this is done while rendering, not in an effect, so the form never renders with the last
  // edit's values: a dropdown field (an MUI Autocomplete, such as TWLink) reports the value it mounts
  // with through onInputChange, which would put the last edit's value back after an effect reset it.
  // The index is needed because two rows of the verse can have the same ID.
  const rowKey = `${rowIndex ?? ''}|${row?.ID}`
  const valuesKey = `${!!open}|${rowKey}`
  const [loadedValuesKey, setLoadedValuesKey] = useState(null)
  if (valuesKey !== loadedValuesKey) {
    setLoadedValuesKey(valuesKey)
    if (open) {
      setValues(getEditableValues(row))
      setGlQuote('')
      setNewId(getNewId?.(row) || null)
    } else {
      setIsQuoteSelectorOpen(false)
    }
  }

  // fill the GL Quote with initialGlQuote when the dialog is shown (it may arrive later, once the literal
  // bible has loaded), but never overwrite what the user typed or cleared in the quote selector
  const changeGlQuote = usePrefillGlQuote({
    open: !!open && !!glQuoteHistory,
    resetKey: rowKey,
    glQuote,
    setGlQuote,
    getCandidate: () => initialGlQuote,
  })

  const openQuoteSelector = () => setIsQuoteSelectorOpen(true)

  const save = () => onSave(newId ? { ...values, ID: newId.id } : values, { glQuote: glQuote.trim() })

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

  const isGlQuoteChanged = !!glQuoteHistory && glQuote.trim() !== (initialGlQuote || '').trim()
  const isChanged = !!newId || isGlQuoteChanged ||
    Object.entries(values).some(([column, value]) => (row?.[column] ?? '') !== value)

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
        {!!newId && (
          <Alert severity="warning" sx={{ mb: 2 }}>
            {translate(newId.message.key, newId.message.params)}
          </Alert>
        )}
        <RowForm
          originalLanguageId={originalLanguageId}
          newRow={values}
          changeRowValue={changeValue}
          columnsFilterOptions={columnsFilterOptions}
          fieldAdornments={fieldAdornments}
          fieldHelperTexts={getHelperTexts()}
        />
        {!!glQuoteHistory && canSelectOrigWords && (
          <GlQuoteLine glQuote={glQuote} isChanged={isGlQuoteChanged} />
        )}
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
          reference={reference}
          glQuote={glQuote}
          onGlQuoteChange={glQuoteHistory ? changeGlQuote : undefined}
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
  /** the row's index in its verse, to tell rows with the same ID apart */
  rowIndex: PropTypes.number,
  /** (row) => { id, message } if the row needs a new ID, or else null (see getReplacementId); called when
   * the row is opened */
  getNewId: PropTypes.func,
  title: PropTypes.string,
  onClose: PropTypes.func.isRequired,
  /** called with (values, { glQuote }): the edited columns (all but Reference, and ID only
   * when it is replaced), and the row's GL Quote (with glQuoteHistory; changing it alone also enables Save) */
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
  /** initial contents of the GL Quote in the quote selector, worked out when the dialog is shown: the
   * row's current GL Quote, or else the literal-bible text aligned to the row's quote */
  initialGlQuote: PropTypes.string,
}
