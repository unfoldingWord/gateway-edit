import React, { useEffect, useState } from 'react'
import PropTypes from 'prop-types'
import { Button, IconButton, Tooltip } from '@mui/material'
import { RxLink2 as SelectWordsIcon } from 'react-icons/rx'
import { AddRowForm, ModelessDialog } from 'scripture-tsv'
import { QuoteSelectionDialog } from '@components/OrigQuoteSelector'
import FieldCheckText, { getOrigQuoteHelperTexts } from '@components/FieldCheckText'
import { checkTags } from '@utils/twLinkHelpers'
import useTwLinkCheck from '@hooks/useTwLinkCheck'

// columns that identify the row and are not edited here
const READ_ONLY_COLUMNS = ['Reference', 'ID']

/**
 * the columns of a TSV row that the form edits
 * @param {object} row
 * @return {object}
 */
function getEditableValues(row) {
  return Object.fromEntries(
    Object.entries(row || {})
      .filter(([column]) => !READ_ONLY_COLUMNS.includes(column) && !column.startsWith('_'))
      .map(([column, value]) => [column, value ?? '']),
  )
}

/**
 * Modeless dialog for editing an existing TSV row. Changes are kept in the
 * dialog until Save, which calls onSave with the changed columns; Cancel
 * throws them away. When the row has OrigWords and the original-language verse
 * is loaded, OrigWords/Occurrence can also be picked with the quote selector.
 */
export default function EditTsvRowDialog({
  open,
  row,
  title = 'Edit Row',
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
}) {
  const [values, setValues] = useState({})
  const [isQuoteSelectorOpen, setIsQuoteSelectorOpen] = useState(false)

  // start from the row's current values each time the dialog opens or another row is edited
  useEffect(() => {
    if (open) {
      setValues(getEditableValues(row))
    } else {
      setIsQuoteSelectorOpen(false)
    }
  }, [open, row?.ID]) // eslint-disable-line react-hooks/exhaustive-deps

  const changeValue = (column, value) => {
    setValues(prev => (prev[column] === value ? prev : { ...prev, [column]: value }))
  }

  const isOrigVerseLoaded = !!origVerseObjects?.length
  const canSelectOrigWords = 'OrigWords' in values

  const fieldAdornments = canSelectOrigWords
    ? {
      OrigWords: (
        <Tooltip title={isOrigVerseLoaded ? 'Select from the original-language verse' : 'The original-language verse is not loaded (still loading, or no verse here)'}>
          {/* span so the tooltip works while the button is disabled */}
          <span>
            <IconButton
              aria-label="select original words"
              onClick={() => setIsQuoteSelectorOpen(true)}
              disabled={!isOrigVerseLoaded}
              color={isQuoteSelectorOpen ? 'primary' : 'default'}
            >
              <SelectWordsIcon />
            </IconButton>
          </span>
        </Tooltip>
      ),
    }
    : undefined

  // warn when TWLink is malformed or its tW article doesn't exist, or Tags don't fit
  const hasTwLink = 'TWLink' in values && !!twArticleConfig
  const twLinkCheck = useTwLinkCheck(values.TWLink, twArticleConfig, open && hasTwLink)

  const isChanged = Object.entries(values).some(([column, value]) => (row?.[column] ?? '') !== value)

  return (
    <>
      <ModelessDialog
        title={title}
        open={open}
        onClose={onClose}
        initialPosition={initialPosition}
        initialSize={initialSize}
        onBoundsChange={onBoundsChange}
        idPrefix="edit-tsv-dialog"
        actions={(
          <>
            <Button onClick={onClose} color="error">Cancel</Button>
            <Button onClick={() => onSave(values)} color="primary" disabled={!isChanged}>Save</Button>
          </>
        )}
      >
        <AddRowForm
          newRow={values}
          changeRowValue={changeValue}
          columnsFilterOptions={columnsFilterOptions}
          fieldAdornments={fieldAdornments}
          fieldHelperTexts={hasTwLink
            ? {
              TWLink: <FieldCheckText check={twLinkCheck} />,
              Tags: <FieldCheckText check={checkTags(values.Tags, values.TWLink)} />,
              ...getOrigQuoteHelperTexts(values, origSegments),
            }
            : undefined}
        />
      </ModelessDialog>
      {canSelectOrigWords && (
        <QuoteSelectionDialog
          open={open && isQuoteSelectorOpen && isOrigVerseLoaded}
          onClose={() => setIsQuoteSelectorOpen(false)}
          title={quoteSelectorTitle}
          verseObjects={origVerseObjects}
          originalLanguageId={originalLanguageId}
          origWords={values.OrigWords}
          occurrence={values.Occurrence || '1'}
          onChange={changes => Object.entries(changes).forEach(([column, value]) => changeValue(column, value))}
          initialPosition={quoteSelectorPosition}
          initialSize={quoteSelectorSize}
          onBoundsChange={onQuoteSelectorBoundsChange}
          getLexiconData={getLexiconData}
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
  /** the original-language verse from verseObjectsToSegments, to check OrigWords/Occurrence */
  origSegments: PropTypes.array,
}
