import React, {
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import PropTypes from 'prop-types'
import {
  Box, Button, IconButton, Tooltip,
} from '@mui/material'
import { EditOutlined as EditIcon } from '@mui/icons-material'
import {
  Card,
  CardContent,
  ErrorDialog,
  ERROR_STATE,
  MANIFEST_NOT_LOADED_ERROR,
  UpdateBranchButton,
  ValidationProblemsPopup,
  ValidationWarningButton,
  useBranchMerger,
  useCardState,
  useContent,
  useContentUpdateProps,
  useMasterMergeProps,
  useUserBranch,
} from 'translation-helps-rcl'
import {
  tsvRowUtils,
  tsvDataActions,
  useTsvData,
  useAddTsv,
  AddRowButton,
  AddRowDialogModeless,
  DeleteRowButton,
  DeleteRowDialog
} from 'uw-scripture-tsv'
const { getChapterVerse } = tsvRowUtils
const { tsvsObjectToFileString } = tsvDataActions
import { getPatch, useEdit } from 'gitea-react-toolkit'
import { getResourceErrorMessage } from 'single-scripture-rcl'
import isEqual from 'deep-equal'
import { getResourceMessage } from '@utils/resources'
import {
  HTTP_CONFIG,
  RESOURCE_HTTP_CONFIG,
  SERVER_MAX_WAIT_TIME_RETRY,
} from '@common/constants'
import generateEditFilePath from '@utils/generateEditFilePath'
import getSha from '@utils/getSha'
import { StoreContext } from '@context/StoreContext'
import { GlQuoteLine, QuoteSelectionDialog, SelectWordsButton } from '@components/OrigQuoteSelector'
import EditTsvRowDialog from '@components/EditTsvRowDialog'
import RowForm from '@components/RowForm'
import FieldCheckText, { getOrigQuoteHelperTexts, getTnQuoteHelperTexts, translateCheckMessages } from '@components/FieldCheckText'
import useTwLinkCheck from '@hooks/useTwLinkCheck'
import useRowValidation from '@hooks/useRowValidation'
import useInitialGlQuote from '@hooks/useInitialGlQuote'
import usePrefillGlQuote from '@hooks/usePrefillGlQuote'
import { countRowIds, getReplacementId } from '@utils/rowValidation'
import { checkTags } from '@utils/twLinkHelpers'
import { verseObjectsToSegments } from '@utils/origQuoteHelpers'
import { translate } from '@utils/lexiconHelpers'
import { delay } from '../utils/resources'

export default function ResourceCard({
  appRef,
  authentication,
  chapter,
  classes,
  disableFilters,
  disableNavigation,
  errorMessage = null,
  filePath,
  getLexiconData,
  glQuoteHistory,
  glBooks,
  hideMarkdownToggle,
  id,
  initialFilters = null,
  languageId,
  loggedInUser,
  mergeCheck,
  onMinimize,
  onResourceError,
  onSaved,
  originalLanguageId,
  origVerseObjects,
  getOrigVerseObjectsForRef,
  owner,
  projectId,
  reloadCount,
  resourceId,
  showSaveChangesPrompt,
  selectedQuote,
  server,
  setCurrentCheck,
  setSavedChanges,
  title = '',
  updateTaDetails,
  useUserLocalStorage,
  verse,
  viewMode,
}) {
  const basicReference = {
    chapter,
    verse,
    projectId,
  }
  const [content, setContent] = useState('')
  const [savedContent, setSavedContent] = useState('');
  const [contextLines, setContextLines] = useState(3);
  const [saved, setSaved] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const doingSaving = useRef(false)
  const [isTsvDeleteDialogOpen, setIsTsvDeleteDialogOpen] = useState(false)
  const [fetchConfig, setFetchConfig] = useState({
    basicReference,
    config: HTTP_CONFIG,
    readyToFetch: false,
  })

  const userLocalStorage =
    useUserLocalStorage?.(`markdownView${id}`, true) || undefined

  const markdownViewState = useState(true)

  const [markdownView, setMarkdownView] = userLocalStorage ?? markdownViewState

  const cardResourceId = (resourceId === 'twl') && (viewMode === 'markdown') ? 'tw' : resourceId
  const isResourceTsv = ['tn', 'tq', 'twl'].includes(cardResourceId)
  // Add/Remove resources to/from the array to enable or disable edit mode.
  const editableResources = ['tw', 'ta', 'tn', 'tq', 'twl']
  const editable = editableResources.includes(cardResourceId)
  const isObs = projectId === 'obs'
  const smallFileSize = 1000;

  function updateTempContent(c) {
    setContent(c)
    setSavedChanges(cardResourceId, false)
  }

  // If content changes then set whether it's saved or not.
  useEffect(() => {
    if (content) {
      setSaved(false)
    } else {
      setSaved(true)
    }
  }, [content])

  // Useful to clear content and saved state when chapter and verse changes.
  useEffect(() => {
    setContent('')
    setSaved(true)
  }, [chapter, verse, filePath])

  // Useful to clear content when selectedQuote.quote and selectedQuote.occurrence change, so that tw clears the content value on selection.
  useEffect(() => {
    if (cardResourceId == 'tw') {
      setContent('')
    }
  }, [cardResourceId, selectedQuote?.quote, selectedQuote?.occurrence])

  const {
    state: {
      branchDetermined,
      contentRef,
      listRef,
      usingUserBranch,
      userEditBranchName,
      workingResourceBranch,
    },
    actions: {
      finishEdit,
      startEdit,
    },
  } = useUserBranch({
    appRef,
    authentication,
    cardId: id,
    cardResourceId,
    // each change re-checks which branches to read from, and so loads the resource again
    checkForEditBranch: reloadCount,
    isObs,
    languageId,
    loggedInUser,
    onResourceError,
    owner,
    server,
    useUserLocalStorage,
  })

  // update fetch configuration if changed
  useEffect(() => {
    const config = usingUserBranch ? RESOURCE_HTTP_CONFIG : HTTP_CONFIG

    config.noCache = true // force no caching

    const newFetchConfig = {
      reference: basicReference,
      config: config,
      readyToFetch: branchDetermined,
    }

    if (!isEqual(fetchConfig, newFetchConfig)) {
      console.log(`ResourceCard() fetchConfig changed to`, { sha, newFetchConfig })
      setFetchConfig(newFetchConfig)
    }
  }, [basicReference, branchDetermined, usingUserBranch])

  const _reference = fetchConfig?.reference
  const {
    fetchResponse,
    items,
    markdown,
    reloadResource,
    resource,
    resourceStatus,
    tsvs,
  } = useContent({
    chapter: _reference?.chapter,
    contentRef,
    filePath,
    httpConfig: fetchConfig?.config,
    languageId,
    loggedInUser,
    listRef,
    onResourceError,
    owner,
    projectId: _reference?.projectId,
    readyToFetch: fetchConfig?.readyToFetch,
    ref: workingResourceBranch,
    resourceId,
    server,
    useUserLocalStorage,
    verse: _reference?.verse,
    viewMode,
    glBooks,
  })

  useEffect(() => {
    if (!savedContent && fetchResponse) {
      const responseUrl = fetchResponse?.config?.url;
      try {
        if (fetchResponse?.data?.errors) {
          console.warn(`ResourceCard: Error return for fetch ${responseUrl}`, fetchResponse)
        } else {
          const repo = `/${languageId}_${cardResourceId}/`
          const isCorrectResponse = responseUrl?.includes(repo);
          if (isCorrectResponse) {
            const base64Decoded = atob(fetchResponse?.data?.content)
            const utf8DecodedArray = new Uint8Array(
              base64Decoded.split('').map(char => char.charCodeAt(0))
            )
            const decoder = new TextDecoder()
            const finalString = decoder.decode(utf8DecodedArray)
            setSavedContent(finalString)
            console.log(`ResourceCard: Response URL ${responseUrl} is for this repo`)
          } else {
            console.warn(`ResourceCard: Response URL ${responseUrl} is NOT for this repo`, { repo, filePath})
            // construct from
          }
        }
      } catch (error) {
        const url = responseUrl || ''
        console.error(`ResourceCard: Error decoding base64 content for ${url}`, error)
      }
    }
  }, [fetchResponse, savedContent])

  const repo = `${languageId}_${cardResourceId}`
  const _useBranchMerger = useBranchMerger({
    server,
    owner,
    repo,
    userBranch: branchDetermined ? userEditBranchName : undefined,
    tokenid: authentication?.token?.sha1,
    userId: authentication?.user?.login
  });

  const {
    state: {
      mergeStatus: mergeToMaster,
      updateStatus: mergeFromMaster,
    },
    actions: {
      checkMergeStatus
    }
  } = _useBranchMerger;

  useEffect(() => {
    if (mergeCheck > 0 && checkMergeStatus) {
      // Wrap in try/catch — dcs-branch-merger can throw on 404/409 from /pulls endpoints
      // when no PR exists for a resource's user branch. This is normal and should not crash the app.
      try {
        const result = checkMergeStatus()
        if (result && typeof result.catch === 'function') {
          result.catch(err => console.warn(`ResourceCard(${cardResourceId}) merge check failed:`, err?.message || err))
        }
      } catch (err) {
        console.warn(`ResourceCard(${cardResourceId}) merge check threw:`, err?.message || err)
      }
    }
  }, [mergeCheck])

  const updateButtonProps = useContentUpdateProps({
    isSaving,
    useBranchMerger: _useBranchMerger,
    onUpdate: () => {
      delay(500).then(() => reloadResource())
    }
  })

  const {
    callUpdateUserBranch,
    isErrorDialogOpen,
    onCloseErrorDialog,
    isLoading: isUpdateLoading,
    dialogMessage,
    dialogTitle,
    dialogLink,
    dialogLinkTooltip
  } = updateButtonProps;

  const onMerge = () => {
    finishEdit()
    delay(500).then(() => {
      reloadResource()
    })
  }

  const { isLoading: isMergeLoading, callMergeUserBranch } = useMasterMergeProps({
    useBranchMerger: _useBranchMerger,
    onMerge,
  })

  useEffect(() => {
    if (isUpdateLoading) {
      setCardsLoadingUpdate(prevCardsLoading => [...prevCardsLoading, cardResourceId])
    } else {
      setCardsLoadingUpdate(prevCardsLoading => prevCardsLoading.filter(cardId => cardId !== cardResourceId))
    }
  }, [isUpdateLoading])

  useEffect(() => {
    if (isMergeLoading) {
      setCardsLoadingMerge(prevCardsLoading => [...prevCardsLoading, cardResourceId])
    } else {
      setCardsLoadingMerge(prevCardsLoading => prevCardsLoading.filter(cardId => cardId !== cardResourceId))
    }
  }, [isMergeLoading])

  useEffect(() => {
    if (cardResourceId) {
      updateMergeState(
        cardResourceId,
        title,
        mergeFromMaster,
        mergeToMaster,
        callUpdateUserBranch,
        callMergeUserBranch,
      )
    }
  },[cardResourceId, mergeFromMaster, mergeToMaster])

  const {
    state: {
      item, headers, filters, fontSize, itemIndex,
    },
    actions: {
      setFilters, setFontSize, setItemIndex, setItemIndexPure,
    },
  } = useCardState({
    chapter,
    id,
    initialFilters,
    items,
    projectId,
    resourceId: cardResourceId,
    selectedQuote,
    setCurrentCheck,
    useUserLocalStorage,
    verse,
  })

  const sha = getSha({
    item, fetchResponse, cardResourceId,
  })
  const editFilePath = generateEditFilePath({
    item,
    resource,
    filePath,
    projectId,
    cardResourceId,
  })

  const {
    error: saveError,
    isError: isSaveError,
    isEditing,
    onSaveEdit,
    onSaveEditPatch,
  } = useEdit({
    sha,
    owner,
    content,
    config: {
      cache: { maxAge: 0 },
      ...authentication?.config,
      token: authentication?.token,
      timeout: SERVER_MAX_WAIT_TIME_RETRY,
      dontCreateBranch: true,
    },
    author: loggedInUser,
    token: authentication?.token,
    branch: workingResourceBranch,
    filepath: editFilePath,
    repo: `${languageId}_${cardResourceId}`,
  })

  useEffect(() => { // when we get a save saveError
    if (saveError && isSaveError) {
      console.warn(`ResourceCard() saveError`, { saveError, isSaveError })
      console.log(`save error`, saveError)
      onResourceError && onResourceError(null, false, null, `Error saving ${languageId}_${cardResourceId} ${saveError}`, true)
    }
  }, [saveError, isSaveError])

  const {
    state: {
      bibleReference: {
        bookId,
      },
    },
    actions: {
      updateMergeState,
      setCardsSaving,
      setCardsLoadingUpdate,
      setCardsLoadingMerge,
    }
  } = useContext(StoreContext)

  useEffect(() => {
    if (updateTaDetails) {
      const {
        Quote, OrigQuote, Occurrence, Reference, SupportReference = null,
      } = item || {}
      updateTaDetails(SupportReference)
      setCurrentCheck({
        quote: Quote || OrigQuote,
        occurrence: Occurrence,
        SupportReference,
        reference: Reference,
      })
    }
  }, [item])

  useEffect(() => {
    const error = resourceStatus?.[ERROR_STATE]

    if (error) { // if error was found do callback
      console.warn(`ResourceCard() resourceStatus error`, { resourceStatus })
      const message = getResourceErrorMessage(resourceStatus) + ` ${owner}/${languageId}/${projectId}/${workingResourceBranch}`
      const isAccessError = resourceStatus[MANIFEST_NOT_LOADED_ERROR]
      onResourceError && onResourceError(message, isAccessError, resourceStatus)
    }
  }, [resourceStatus?.[ERROR_STATE]])

  const message = getResourceMessage(resourceStatus, owner, languageId, resourceId, server, workingResourceBranch)

  /**
   * Handles successful save operations for resource content.
   *
   * Updates the saved state, notifies parent components of the save,
   * stores the saved content for future patch operations, and triggers
   * a resource reload after a short delay.
   *
   * @param {string} contentToSave - The content that was successfully saved
   */
  function handleSaveSuccess(contentToSave) {
    setSaved(true)
    setSavedChanges(cardResourceId, true)
    // console.log('setting saved content', contentToSave?.substring(0, 100));
    setSavedContent(contentToSave);
    delay(500).then(() => {
      console.info('handleSaveEdit() Reloading resource')
      reloadResource()
      onSaved?.(cardResourceId)
    })
  }

  /**
   * Handles saving edits to a resource file.
   *
   * This function manages the process of saving content changes to a resource file,
   * including creating user branches if needed, applying patches for large files,
   * and handling save errors.
   *
   * @param {string} newContent - The new content to save. Defaults to empty string.
   * @returns {Promise<void>}
   *
   * @async
   *
   * Process:
   * 1. Sets saving state and updates card saving status
   * 2. If no user branch exists, creates one via startEdit()
   * 3. For large files (> smallFileSize), attempts to send a diff patch
   * 4. Falls back to sending full file content if patch is too large
   * 5. On success: updates saved state, reloads resource
   * 6. On failure: handles errors and retries with larger context
   *
   * @see startEdit - Creates a new user branch for editing
   * @see onSaveEditPatch - Saves changes using diff patch
   * @see onSaveEdit - Saves full file content
   * @see reloadResource - Reloads the resource after successful save
   */
  async function handleSaveEdit(newContent = '') {
    // Save edit, if successful trigger resource reload and set saved to true.
    setCardsSaving(prevCardsSaving => [...prevCardsSaving, cardResourceId])
    const saveEdit = async (branch, newContent) => {
      console.log(`handleSaveEdit() saving edit branch`, { sha, resource })
      setIsSaving(true)
      const contentToSave = newContent || content;

      let success = false
      let doDiffPatch = isResourceTsv && contentToSave.length > smallFileSize
      let diffPatch = ''

      if (doDiffPatch) {
        // console.log(`handleSaveEdit() calculating diff`)
        const same = (savedContent === contentToSave)
        if (same) {
          // console.log(`handleSaveEdit() content unchanged, skipping diff`)
          doDiffPatch = false
        } else { // content changed
          diffPatch = getPatch(editFilePath, savedContent, contentToSave, false, contextLines)
          if (diffPatch && (diffPatch.length > savedContent.length * 3 / 4)) { // if patch is too large
            console.log(`handleSaveEdit() diff too large ${diffPatch.length}, original ${savedContent.length}`)
            doDiffPatch = false
          }
        }
      }

      if (doDiffPatch) { // if short content, save directly
        console.log(`handleSaveEdit() sending patch length ${diffPatch.length}, full file is ${contentToSave.length}`)
        success = await onSaveEditPatch(branch, diffPatch)
      } else { // if long content, send patch
        console.log(`handleSaveEdit() sending full file ${content.length}`)
        success = await onSaveEdit(branch, newContent)
      }

      if (success) {
        handleSaveSuccess(contentToSave)
      } else {
        console.warn(`handleSaveEdit() failed to save edit branch`, {sha, resource})

        if (doDiffPatch) {
          // increase contextLines and try again
          let newContextLines = contextLines + 1
          if (newContextLines > 10) {
            newContextLines = 3
          }
          setContextLines(newContextLines)

          // // TODO - patch retry - doesn't yet work, but maybe later come up with something quicker then uploadling whole file
          // console.log(`handleSaveEdit() bump newContextLines and retry`)
          // diffPatch = getPatch(editFilePath, savedContent, contentToSave, false, newContextLines)
          // success = await onSaveEditPatch(branch, diffPatch)

          // full save
          console.log(`handleSaveEdit() fall back to sending full file ${content.length}`)
          success = await onSaveEdit(branch, newContent)

          if (success) {
            handleSaveSuccess(contentToSave)
          }
        }

        const message =
          getResourceErrorMessage(resourceStatus) +
          ` ${owner}/${languageId}/${projectId}/${workingResourceBranch}`
        const isAccessError = resourceStatus[MANIFEST_NOT_LOADED_ERROR]
        onResourceError &&
          onResourceError(message, isAccessError, resourceStatus)
      }
      setIsSaving(false)
      setCardsSaving(prevCardsSaving => prevCardsSaving.filter(cardId => cardId !== cardResourceId))
    }

    if (!doingSaving.current) {
      doingSaving.current = true

      try {
        // If not using user branch create it then save the edit.
        if (!usingUserBranch) {
          // console.log(`handleSaveEdit() creating edit branch`, {sha, resource})
          const branch = await startEdit()

          if (branch) {
            await saveEdit(branch, newContent)
          } else { // if error on branch creation
            console.warn(`ResourceCard() handleSaveEdit() error creating edit branch`, {sha, resource})
            onResourceError && onResourceError(null, false, null, `Error creating edit branch ${languageId}_${resourceId}`, true)
          }
        } else {// Else just save the edit.
          // console.log(`handleSaveEdit() using edit branch`, {sha, resource})
          await saveEdit(null, newContent)
        }
      } catch (error) {
        console.log(`handleSaveEdit() exception saving`, {sha, resource}, error)
      }
      doingSaving.current = false
    } else {
      console.log(`handleSaveEdit() already saving`, {sha, resource})
    }
  }

  // columns whose edit/add fields get a dropdown of the values already used in the book
  const columnsFilter = ['Reference', 'Chapter', 'Verse', 'SupportReference', 'TWLink'];

  // the file content after the last TSV edit, so an edit can be saved straight away
  const lastTsvContentRef = useRef(null)
  const updateTsvContent = (newContent) => {
    lastTsvContentRef.current = newContent
    updateTempContent(newContent)
  }

  /**
   * Adds a row to a TSV (Tab-Separated Values) data set.
   *
   * @param {Object} row - The row to be added. Must contain a 'Reference' field formatted as 'chapter:verse'.
   *
   * @throws {Error} Throws an error if the 'Reference' field is not in the correct 'chapter:verse' format.
   *
   * @todo Consider adding more validation for TSV properties as currently since it's quite generic.
   */
  const addRowToTsv = row => {
    const { Reference: reference } = row

    try {
      const { chapter: inputChapter, verse: inputVerse } =
        getChapterVerse(reference)

      const isNewRowInDifferentRef = inputChapter !== Number(chapter) || inputVerse !== Number(verse)
      const newTsvs = isNewRowInDifferentRef
        ? onTsvAdd(row, inputChapter, inputVerse, bookId, 0)
        : onTsvAdd(row, chapter, verse, bookId, itemIndex)

      handleSaveEdit(tsvsObjectToFileString(newTsvs))

      if (items.length) setItemIndexPure(itemIndex + 1)
      // tWL: the new row is selected, so show its tW article
      if (cardResourceId === 'twl' && !isNewRowInDifferentRef) {
        setCurrentCheck?.(getTwlCheck(row))
      }
    } catch (error) {
      console.error(
        'Input reference in new row is not of type chapter:verse',
        error
      )
    }
  }

  const deleteTsvRow = () => {
    const newTsvs = onTsvDelete(itemIndex)
    handleSaveEdit(tsvsObjectToFileString(newTsvs))
    setIsTsvDeleteDialogOpen(false)
    const newItemIndex = (itemIndex !== 0) ? itemIndex - 1 : 0
    if (itemIndex !== 0) setItemIndexPure(newItemIndex)
    // tWL: another row is now selected, so show its tW article
    const selectedRow = newTsvs?.[chapter]?.[verse]?.[newItemIndex]
    if (cardResourceId === 'twl' && selectedRow) {
      setCurrentCheck?.(getTwlCheck(selectedRow))
    }
  }

  const { getTsvRow, onTsvAdd, onTsvDelete, onTsvEdit } = isResourceTsv
    ? useTsvData({ tsvs, verse, chapter, itemIndex, setContent: updateTsvContent })
    : {}

  const {
    isAddRowDialogOpen,
    openAddRowDialog,
    closeAddRowDialog,
    submitRowEdits,
    newRow,
    changeRowValue,
    columnsFilterOptions
  } = isResourceTsv
    ? useAddTsv({ tsvs, chapter, verse, itemIndex, columnsFilter, addRowToTsv })
    : {}

  // remember where the user put the add row dialog and how big they made it,
  // separately for each resource type since their forms have different columns
  const addRowDialogBoundsState = useState(null)
  const [addRowDialogBounds, setAddRowDialogBounds] =
    useUserLocalStorage?.(`addRowDialogBounds_${resourceId}`, null) || addRowDialogBoundsState

  // the add row dialog is modeless, so close it if the user navigates to a different reference
  const isAddRowDialogOpenRef = useRef(isAddRowDialogOpen)
  isAddRowDialogOpenRef.current = isAddRowDialogOpen

  useEffect(() => {
    if (isAddRowDialogOpenRef.current) {
      closeAddRowDialog()
    }
  }, [bookId, chapter, verse])

  // tWL and tN: select the quote (tWL OrigWords, tN Quote) and Occurrence from the original-language verse
  const QUOTE_COLUMNS = { twl: 'OrigWords', tn: 'Quote' }
  const quoteColumn = QUOTE_COLUMNS[cardResourceId]
  const canSelectOrigWords = isResourceTsv && !!quoteColumn && !!newRow && quoteColumn in newRow
  const isTn = isResourceTsv && cardResourceId === 'tn'
  // tN: the verse(s) of the new row's Reference, which can be a range such as 1:3-4
  const tnRowReference = isTn ? newRow?.Reference : undefined
  const tnRowVerseObjects = useMemo(
    () => (tnRowReference && getOrigVerseObjectsForRef ? getOrigVerseObjectsForRef(tnRowReference) : null),
    [tnRowReference, getOrigVerseObjectsForRef],
  )
  const quoteVerseObjects = tnRowVerseObjects || origVerseObjects
  const isOrigVerseLoaded = !!quoteVerseObjects?.length
  const [isQuoteSelectorOpen, setIsQuoteSelectorOpen] = useState(false)
  // the new row's GL Quote: starts as its initial GL Quote and follows the GL Quote in the selector;
  // saved with the row as a selection the user made
  const [addRowGlQuote, setAddRowGlQuote] = useState('')
  // tWL: the GL Quote the list shows for the row Add was clicked on
  const [addRowItemGlQuote, setAddRowItemGlQuote] = useState('')
  const quoteSelectorBoundsState = useState(null)
  const [quoteSelectorBounds, setQuoteSelectorBounds] =
    useUserLocalStorage?.('quoteSelectionDialogBounds', null) || quoteSelectorBoundsState

  // the selector belongs to the add row dialog, so it closes with it (this also
  // covers navigating to another verse, which closes the add row dialog)
  useEffect(() => {
    if (!isAddRowDialogOpen) {
      setIsQuoteSelectorOpen(false)
      setAddRowGlQuote('')
    }
  }, [isAddRowDialogOpen])

  // the selector reports OrigWords/Occurrence; OrigWords goes in this card's quote column
  const onQuoteChange = (changes) => {
    Object.entries(changes).forEach(([columnName, value]) =>
      changeRowValue(columnName === 'OrigWords' ? quoteColumn : columnName, value))
  }

  // tWL and tN: dialog for editing all the columns of an existing row (tWL: a pencil on each
  // row of the list; tN: in the title bar, for the note shown). Not tied to markdownView:
  // the tWL list hides that toggle, like the Add and Delete buttons do.
  const canEditRows = isResourceTsv && (cardResourceId === 'twl' || cardResourceId === 'tn') && editable
  // rows changed by the edit dialog: the list shows their new values until the reload after saving.
  // { index, itemId, rowId }: saving can replace a bad ID, so the ID in the list and the saved one
  const [editedRows, setEditedRows] = useState([])
  const [editRowIndex, setEditRowIndex] = useState(null)
  const editRow = (editRowIndex !== null) ? getTsvRow?.(editRowIndex) : null
  const editRowDialogBoundsState = useState(null)
  const [editRowDialogBounds, setEditRowDialogBounds] =
    useUserLocalStorage?.(`editRowDialogBounds_${resourceId}`, null) || editRowDialogBoundsState

  // tN: the verse(s) of the edited row's Reference (can be a range), to select and check its Quote
  const editRowReference = isTn ? editRow?.Reference : undefined
  const editRowVerseObjects = useMemo(
    () => (editRowReference && getOrigVerseObjectsForRef ? getOrigVerseObjectsForRef(editRowReference) : null),
    [editRowReference, getOrigVerseObjectsForRef],
  )
  const editRowSegments = useMemo(() => verseObjectsToSegments(editRowVerseObjects), [editRowVerseObjects])
  // tN: the note shown is `item`, from the last load, so show the saved edits until the reload
  // { itemId, row }: itemId is the note's ID in `item`, as saving can replace a bad ID
  const [tnSaved, setTnSaved] = useState(null)
  const shownItem = useMemo(() => {
    if (!tnSaved || !item || tnSaved.itemId !== item.ID) {
      return item
    }
    const tnSavedRow = tnSaved.row
    const changedValues = Object.fromEntries(Object.keys(item)
      .filter(column => column in tnSavedRow)
      .map(column => [column, tnSavedRow[column]]))
    return { ...item, ...changedValues }
  }, [item, tnSaved])

  useEffect(() => {
    setTnSaved(null)
  }, [item])

  useEffect(() => {
    setEditedRows([])
    setEditRowIndex(null)
  }, [bookId, chapter, verse, filePath])

  // only one editor at a time: opening the add row dialog closes the edit dialog
  useEffect(() => {
    if (isAddRowDialogOpen) {
      setEditRowIndex(null)
    }
  }, [isAddRowDialogOpen])

  const getTwlCheck = (row) => {
    const twLinkParts = (row?.TWLink || '').split('/')
    return {
      quote: row?.OrigWords,
      occurrence: row?.Occurrence,
      SupportReference: twLinkParts[twLinkParts.length - 1],
      reference: row?.Reference,
    }
  }

  // same as clicking the row: don't lose unsaved tW edits when the selection changes
  const selectTwlRow = (rowIndex) => {
    const prompt = showSaveChangesPrompt ? showSaveChangesPrompt('tw', setContent) : Promise.resolve()
    return prompt.then(() => {
      setItemIndexPure(rowIndex)
      const row = getTsvRow(rowIndex)
      row && setCurrentCheck?.(getTwlCheck(row))
    })
  }

  const openEditRowDialog = (rowIndex) => {
    if (isTn) { // the note shown: nothing else to select
      isAddRowDialogOpen && closeAddRowDialog()
      setEditRowIndex(rowIndex)
      return
    }
    selectTwlRow(rowIndex).then(() => {
      isAddRowDialogOpen && closeAddRowDialog()
      setEditRowIndex(rowIndex)
    })
  }

  /**
   * apply the edit dialog's changes to its row and save the file, and save the row's GL Quote with its
   * quote for GL quote suggestions
   * @param {object} changes - edited columns
   * @param {object} [extra]
   * @param {string} [extra.glQuote] - the row's GL Quote from the dialog
   */
  const saveEditedRow = (changes, { glQuote = '' } = {}) => {
    const rowIndex = editRowIndex
    const row = getTsvRow(rowIndex)
    if (!row) {
      setEditRowIndex(null)
      return
    }
    if (glQuoteHistory && glQuote && quoteColumn) {
      const quote = changes[quoteColumn] ?? row[quoteColumn]
      const occurrence = changes.Occurrence ?? row.Occurrence
      // only a selection the user made: unchanged, it is the literal bible's own alignment (already used)
      const isSelectionChanged = glQuote !== (editRowInitialGlQuote || '').trim() ||
        quote !== row[quoteColumn] || String(occurrence) !== String(row.Occurrence)
      if (isSelectionChanged) {
        glQuoteHistory.saveSelection(glQuote, quote, occurrence, isTn ? editRowVerseObjects : origVerseObjects)
      }
    }
    const isRowChanged = Object.entries(changes).some(([column, value]) => (row[column] ?? '') !== value)
    if (!isRowChanged) { // only the GL Quote changed: nothing to write to the file
      setEditRowIndex(null)
      return
    }
    const newRow = { ...row, ...changes }
    delete newRow.glQuote
    delete newRow.markdown
    delete newRow.filePath
    delete newRow.fetchResponse
    lastTsvContentRef.current = null
    onTsvEdit(newRow, rowIndex)
    if (isTn) {
      setTnSaved({ itemId: item?.ID, row: newRow })
      updateTaDetails?.(newRow.SupportReference)
      setCurrentCheck?.({
        quote: newRow.Quote,
        occurrence: newRow.Occurrence,
        SupportReference: newRow.SupportReference,
        reference: newRow.Reference,
      })
    } else {
      setEditedRows(rows => [
        ...rows.filter(({ index }) => index !== rowIndex),
        { index: rowIndex, itemId: items?.[rowIndex]?.ID, rowId: newRow.ID },
      ])
      setCurrentCheck?.(getTwlCheck(newRow))
    }
    setEditRowIndex(null)
    if (lastTsvContentRef.current) {
      handleSaveEdit(lastTsvContentRef.current)
    }
  }

  // items come from the last load, so show rows changed by the edit dialog from the TSV data
  const listItems = (editedRows.length && items)
    ? items.map((listItem, index) => {
      const editedRow = editedRows.find(edited => edited.index === index)
      const tsvRow = editedRow ? getTsvRow(index) : null
      const isIdReplaced = editedRow?.itemId === listItem?.ID && editedRow?.rowId === tsvRow?.ID
      if (!tsvRow || (listItem?.ID && tsvRow.ID !== listItem.ID && !isIdReplaced)) {
        return listItem
      }
      const changedValues = Object.fromEntries(Object.keys(listItem)
        .filter(column => column in tsvRow)
        .map(column => [column, tsvRow[column]]))
      return { ...listItem, ...changedValues }
    })
    : items

  const quoteSelectorTitle = `${translate('quote_select.title')} - ${bookId?.toUpperCase()} ${chapter}:${verse}`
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

  // tWL: warn when TWLink is malformed or its tW article doesn't exist, when Tags
  // don't fit, or when OrigWords/Occurrence aren't in the original-language verse.
  // tN: warn when Quote/Occurrence don't fit the verse(s) of the row's Reference.
  const origSegments = useMemo(() => verseObjectsToSegments(origVerseObjects), [origVerseObjects])
  const quoteSegments = useMemo(() => verseObjectsToSegments(quoteVerseObjects), [quoteVerseObjects])

  // GL quote suggestions: the row's own verse, and its literal-bible text to start the GL Quote with
  const addRowReference = newRow?.Reference || `${chapter}:${verse}`
  // initial GL Quote for the selector, worked out when the add row dialog is shown: the GL Quote of the
  // row Add was clicked on (tWL list), or else the literal-bible text aligned to the row's quote
  const addRowInitialGlQuote = useInitialGlQuote({
    open: !!isAddRowDialogOpen && canSelectOrigWords && !!glQuoteHistory,
    itemGlQuote: addRowItemGlQuote,
    getAlignedGlQuote: () => glQuoteHistory?.getGlQuote(newRow?.[quoteColumn], newRow?.Occurrence, addRowReference),
  })
  // fill the new row's GL Quote with it (it may arrive later, once the literal bible has loaded), but never
  // overwrite what the user typed or cleared in the selector
  const changeAddRowGlQuote = usePrefillGlQuote({
    open: !!isAddRowDialogOpen && canSelectOrigWords && !!glQuoteHistory,
    glQuote: addRowGlQuote,
    setGlQuote: setAddRowGlQuote,
    getCandidate: () => addRowInitialGlQuote,
  })
  const openQuoteSelector = () => setIsQuoteSelectorOpen(true)
  const getAddRowSuggestions = glQuoteHistory
    ? (glQuote, segments) => glQuoteHistory.getSuggestions(glQuote, segments, addRowReference)
    : undefined
  const submitAddRow = () => {
    if (glQuoteHistory && addRowGlQuote.trim() && quoteColumn) {
      glQuoteHistory.saveSelection(addRowGlQuote, newRow?.[quoteColumn], newRow?.Occurrence, quoteVerseObjects)
    }
    submitRowEdits()
  }
  const twArticleConfig = {
    server,
    owner,
    languageId,
    ref: appRef || 'master',
    token: authentication?.token?.sha1,
  }
  const isTwl = isResourceTsv && cardResourceId === 'twl'
  const addRowTwLinkCheck = useTwLinkCheck(
    newRow?.TWLink,
    twArticleConfig,
    isTwl && isAddRowDialogOpen && 'TWLink' in (newRow || {}),
  )

  const getAddRowHelperTexts = () => {
    if (isTwl) {
      return {
        TWLink: <FieldCheckText check={addRowTwLinkCheck} />,
        Tags: <FieldCheckText check={checkTags(newRow?.Tags, newRow?.TWLink)} />,
        ...getOrigQuoteHelperTexts(newRow, origSegments),
      }
    }
    if (isTn) {
      return getTnQuoteHelperTexts(newRow, quoteSegments)
    }
    return undefined
  }

  const TsvForm = isResourceTsv
    ? (
        <>
          <RowForm
            originalLanguageId={originalLanguageId}
            newRow={newRow}
            changeRowValue={changeRowValue}
            columnsFilterOptions={columnsFilterOptions}
            fieldAdornments={fieldAdornments}
            fieldHelperTexts={getAddRowHelperTexts()}
          />
          {!!glQuoteHistory && canSelectOrigWords && (
            <GlQuoteLine
              glQuote={addRowGlQuote}
              isChanged={addRowGlQuote.trim() !== (addRowInitialGlQuote || '').trim()}
            />
          )}
        </>
      )
    : null

  // initial GL Quote for the edit dialog's selector, worked out when the dialog is shown: the row's GL
  // Quote in the tWL list, or else the literal-bible text aligned to the row's quote
  const editRowVerseRef = editRow?.Reference || `${chapter}:${verse}`

  function getCurrentGlQuote() {
    // the GL phrase the literal bible's alignments give for the row's original-language quote
    const glQuote = glQuoteHistory?.getGlQuote(editRow?.[quoteColumn], editRow?.Occurrence, editRowVerseRef);
    return glQuote;
  }

  const editRowInitialGlQuote = useInitialGlQuote({
    open: !!editRow && !!glQuoteHistory && !!quoteColumn && quoteColumn in editRow,
    resetKey: `${editRowIndex}|${editRow?.ID}`, // two rows of the verse can have the same ID
    itemGlQuote: (isTwl && editRowIndex !== null && listItems?.[editRowIndex]?.ID === editRow?.ID)
      ? listItems[editRowIndex]?.glQuote
      : '',
    getAlignedGlQuote: () => getCurrentGlQuote(),
  })

  // warnings for problems in the rows of the current verse (tWL and tN), including unsaved edits. While
  // another verse is loading the rows are still those of the last one, so they aren't checked.
  const canValidateRows = (isTwl || isTn) && !message && !errorMessage && !isEditing
  const validatedRows = canValidateRows
    ? items?.map((listItem, index) => {
      const tsvRow = getTsvRow(index)
      const isSameRow = tsvRow && (tsvRow.ID === listItem.ID || tsvRow.Reference === listItem.Reference)
      return isSameRow ? tsvRow : listItem
    })
    : null
  const rowProblems = useRowValidation({
    rows: validatedRows,
    resourceId: cardResourceId,
    tsvs,
    chapter,
    verse,
    origVerseObjects,
    getOrigVerseObjectsForRef,
    articleConfig: twArticleConfig,
  })
  // a row with a blank, invalid or duplicate ID gets a new one when it is edited
  const getNewRowId = row => getReplacementId(row, countRowIds(tsvs, chapter, verse, validatedRows || []))
  const [isProblemsPopupOpen, setIsProblemsPopupOpen] = useState(false)
  const shownNoteProblems = (isTn && rowProblems[itemIndex]) || []

  useEffect(() => {
    setIsProblemsPopupOpen(false)
  }, [bookId, chapter, verse])

  // every problem in the verse, for the popup
  const problemsList = rowProblems.flatMap((problems, rowIndex) => {
    const number = rowIndex + 1
    const quote = validatedRows?.[rowIndex]?.OrigWords
    const current = isTn && rowIndex === itemIndex
    let reference

    if (isTn) {
      reference = translate(current ? 'validation.note_current' : 'validation.note', { number })
    } else {
      reference = translate(quote ? 'validation.row_quote' : 'validation.row', { number, quote })
    }
    return problems.map(problem => ({
      rowIndex, current, reference, message: translateCheckMessages([problem]),
    }))
  })

  // tooltip of the warning in the card's icon bar: for tN, which notes have problems
  const getProblemsTitle = () => {
    if (!isTn) {
      return translate(`validation.problems_${problemsList.length === 1 ? 'one' : 'many'}`, { count: problemsList.length })
    }
    const total = rowProblems.length

    if (total === 1) {
      return translate('validation.notes_only')
    }
    const noteIndexes = rowProblems.map((_, index) => index).filter(index => rowProblems[index].length)
    const notes = noteIndexes
      .map(index => index === itemIndex ? translate('validation.notes_current', { number: index + 1 }) : index + 1)
      .join(', ')
    return translate(`validation.notes_${noteIndexes.length === 1 ? 'one' : 'many'}`, {
      count: noteIndexes.length, total, notes,
    })
  }

  const goToProblem = ({ rowIndex }) => {
    setIsProblemsPopupOpen(false)

    if (isTwl) {
      selectTwlRow(rowIndex).catch(() => {}) // the user stayed to save changes
    } else if (rowIndex !== itemIndex) { // same as the card's arrows
      const sameSupportReference = items?.[itemIndex]?.SupportReference === items?.[rowIndex]?.SupportReference
      const prompt = showSaveChangesPrompt
        ? showSaveChangesPrompt(cardResourceId, setContent, { sameSupportReference })
        : Promise.resolve()
      prompt.then(() => setItemIndex(rowIndex)).catch(() => {})
    }
  }

  // tWL: warning on a row of the list
  const getRowWarningButton = (rowIndex) => !!rowProblems[rowIndex]?.length && (
    <ValidationWarningButton
      title={rowProblems[rowIndex].map(problem => translateCheckMessages([problem])).join('\n')}
      onClick={(event) => {
        event.stopPropagation() // the row's own click handler would toggle its selection
        canEditRows ? openEditRowDialog(rowIndex) : setIsProblemsPopupOpen(true)
      }}
    />
  )

  // tN: only one note is shown at a time, so say when it is the one with the problem
  const shownNoteWarning = !!shownNoteProblems.length && (
    <Box
      id={`${id}_note_warning`}
      role='status'
      sx={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 1,
        padding: '4px 8px',
        marginBottom: '8px',
        backgroundColor: '#FFF8E1',
        borderLeft: '4px solid #FBC02D',
        wordBreak: 'break-word',
      }}
    >
      <span>{translate('validation.this_note', { problems: translateCheckMessages(shownNoteProblems) })}</span>
      {canEditRows && (
        <Button size='small' color='inherit' onClick={() => openEditRowDialog(itemIndex)}>
          {translate('validation.edit')}
        </Button>
      )}
    </Box>
  )

  const cardLabels = {
    markdown: translate('card.markdown'),
    minimize: translate('card.minimize'),
    preview: translate('card.preview'),
    save: translate('card.save'),
    saved: translate('card.saved'),
  }

  // The buttons are rendered in every row of the tWL list, so the dialogs are kept
  // separate and rendered only once (see TsvDialogs below). Otherwise each row
  // would open its own copy of the dialog.
  // A new row starts as a copy of the row Add was clicked on (the current row for
  // the toolbar button). getTsvRow includes unsaved edits to that row.
  const AddTsvButton = isResourceTsv
    ? (
      <AddRowButton onClick={() => {
        setAddRowItemGlQuote(listItems?.[itemIndex]?.glQuote || '')
        openAddRowDialog(getTsvRow(itemIndex))
      }}
      />
    )
    : null

  const getRowAddButton = (rowIndex) => isResourceTsv
    ? (
      <AddRowButton onClick={() => {
        setAddRowItemGlQuote(listItems?.[rowIndex]?.glQuote || '')
        openAddRowDialog(getTsvRow(rowIndex) || rowIndex)
      }}
      />
    )
    : null

  const DeleteTsvButton = isResourceTsv
    ? <DeleteRowButton onClick={() => setIsTsvDeleteDialogOpen(true)} />
    : null

  const TsvDialogs = isResourceTsv
    ? (
      <>
        <AddRowDialogModeless
          open={isAddRowDialogOpen}
          onClose={closeAddRowDialog}
          onSubmit={submitAddRow}
          tsvForm={TsvForm}
          initialPosition={addRowDialogBounds ? { x: addRowDialogBounds.x, y: addRowDialogBounds.y } : undefined}
          initialSize={addRowDialogBounds ? { width: addRowDialogBounds.width, height: addRowDialogBounds.height } : undefined}
          onBoundsChange={setAddRowDialogBounds}
        />
        {canSelectOrigWords && (
          <QuoteSelectionDialog
            open={isQuoteSelectorOpen && isOrigVerseLoaded}
            onClose={() => setIsQuoteSelectorOpen(false)}
            title={quoteSelectorTitle}
            quoteColumn={quoteColumn}
            verseObjects={quoteVerseObjects}
            originalLanguageId={originalLanguageId}
            origWords={newRow[quoteColumn]}
            occurrence={newRow.Occurrence}
            onChange={onQuoteChange}
            initialPosition={quoteSelectorBounds ? { x: quoteSelectorBounds.x, y: quoteSelectorBounds.y } : undefined}
            initialSize={quoteSelectorBounds ? { width: quoteSelectorBounds.width, height: quoteSelectorBounds.height } : undefined}
            onBoundsChange={setQuoteSelectorBounds}
            getLexiconData={getLexiconData}
            reference={addRowReference}
            glQuote={addRowGlQuote}
            onGlQuoteChange={glQuoteHistory ? changeAddRowGlQuote : undefined}
            getSuggestions={getAddRowSuggestions}
            suggestionsStatus={glQuoteHistory?.status}
          />
        )}
        {canEditRows && (
          <EditTsvRowDialog
            open={!!editRow}
            row={editRow}
            rowIndex={editRowIndex ?? undefined}
            getNewId={getNewRowId}
            title={`${translate('edit_row.title')} - ${bookId?.toUpperCase()} ${editRow?.Reference || `${chapter}:${verse}`}${editRow?.ID ? ` (${editRow.ID})` : ''}`}
            onClose={() => setEditRowIndex(null)}
            onSave={saveEditedRow}
            columnsFilterOptions={columnsFilterOptions}
            initialPosition={editRowDialogBounds ? { x: editRowDialogBounds.x, y: editRowDialogBounds.y } : undefined}
            initialSize={editRowDialogBounds ? { width: editRowDialogBounds.width, height: editRowDialogBounds.height } : undefined}
            onBoundsChange={setEditRowDialogBounds}
            origVerseObjects={isTn ? editRowVerseObjects : origVerseObjects}
            originalLanguageId={originalLanguageId}
            getLexiconData={getLexiconData}
            quoteColumn={quoteColumn}
            quoteSelectorTitle={isTn
              ? `${translate('quote_select.title')} - ${bookId?.toUpperCase()} ${editRow?.Reference || `${chapter}:${verse}`}`
              : quoteSelectorTitle}
            quoteSelectorPosition={quoteSelectorBounds ? { x: quoteSelectorBounds.x, y: quoteSelectorBounds.y } : undefined}
            quoteSelectorSize={quoteSelectorBounds ? { width: quoteSelectorBounds.width, height: quoteSelectorBounds.height } : undefined}
            onQuoteSelectorBoundsChange={setQuoteSelectorBounds}
            twArticleConfig={isTwl ? twArticleConfig : undefined}
            origSegments={isTn ? editRowSegments : origSegments}
            glQuoteHistory={glQuoteHistory}
            reference={editRowVerseRef}
            initialGlQuote={editRowInitialGlQuote}
          />
        )}
        <DeleteRowDialog
          open={isTsvDeleteDialogOpen}
          onClose={() => setIsTsvDeleteDialogOpen(false)}
          onSubmit={deleteTsvRow}
          currentRow={getTsvRow(itemIndex)}
        />
      </>
    )
    : null

  // tN title bar: edit the note shown
  const EditTsvButton = (canEditRows && isTn && items?.length)
    ? (
      <Tooltip title={translate('edit_row.button_hint')}>
        <span>
          <IconButton
            aria-label={translate('edit_row.button_hint')}
            onClick={() => openEditRowDialog(itemIndex)}
            color={editRowIndex !== null ? 'primary' : 'default'}
            disabled={!getTsvRow?.(itemIndex)}
          >
            <EditIcon />
          </IconButton>
        </span>
      </Tooltip>
    )
    : null

  const TsvAddAndDeleteButtons = <>{AddTsvButton}{DeleteTsvButton}{EditTsvButton}</>

  // buttons for each row of the tWL list; with editing on, also a button to edit the row
  const twlRowActionButtons = ({ rowIndex }) => (
    <>
      {getRowWarningButton(rowIndex)}
      {getRowAddButton(rowIndex)}
      {DeleteTsvButton}
      {canEditRows && (
        <Tooltip title={translate('edit_row.button_hint')}>
          <span>
            <IconButton
              aria-label={translate('edit_row.button_hint')}
              onClick={(event) => {
                event.stopPropagation() // the row's own click handler would toggle its selection
                openEditRowDialog(rowIndex)
              }}
              color={editRowIndex === rowIndex ? 'primary' : 'default'}
            >
              <EditIcon />
            </IconButton>
          </span>
        </Tooltip>
      )}
    </>
  )

  const onRenderToolbar = ({ items: toolbarItems }) =>
    [...toolbarItems
    , (<>
        <UpdateBranchButton {...updateButtonProps} isLoading={isUpdateLoading || isSaving}/>
        <ErrorDialog title={dialogTitle} content={dialogMessage} open={isErrorDialogOpen} onClose={onCloseErrorDialog} isLoading={ isUpdateLoading || isSaving } link={dialogLink} linkTooltip={dialogLinkTooltip} />
      </>)
    // If no items, only add add button to header for all tsv resources
    // If TSVs, only add button to header if no items. Else will display in table
    , isResourceTsv && !items?.length ? AddTsvButton
      : isResourceTsv && cardResourceId !== 'twl' ? TsvAddAndDeleteButtons
      : (<></>)
    ]

  const cardContent = (
    <CardContent
      cardResourceId={cardResourceId}
      editable={editable && markdownView}
      errorMessage={
        isEditing ? 'Saving Resource...' : message || errorMessage
      }
      filters={filters}
      fontSize={fontSize}
      id={`${id}_content`}
      item={shownItem}
      items={listItems}
      languageId={languageId}
      markdown={
        (cardResourceId === 'ta' || cardResourceId === 'tw') &&
        content.length > 0
          ? content
          : markdown
      } // Adding content value to maintain edit changes even when switching between markdown and html views on tA.
      markdownView={markdownView}
      onEdit={updateTempContent}
      onTsvEdit={onTsvEdit}
      twlActionButtons={twlRowActionButtons}
      selectedQuote={selectedQuote}
      setContent={setContent}
      setCurrentCheck={setCurrentCheck}
      setItemIndex={setItemIndexPure}
      shouldDisableClick={isAddRowDialogOpen || isTsvDeleteDialogOpen}
      showSaveChangesPrompt={showSaveChangesPrompt}
      updateTaDetails={updateTaDetails}
      viewMode={viewMode}
    />
  )

  return (
    <>
      <Card
        alert={!!problemsList.length}
        alertTitle={problemsList.length ? getProblemsTitle() : ''}
        onAlertClick={() => setIsProblemsPopupOpen(true)}
        labels={cardLabels}
        cardResourceId={cardResourceId}
        classes={classes}
        disableFilters={disableFilters}
        disableNavigation={disableNavigation}
        editable={editable && markdownView}
        filters={filters}
        fontSize={fontSize}
        headers={headers}
        hideMarkdownToggle={hideMarkdownToggle}
        id={id}
        items={items}
        itemIndex={itemIndex}
        markdownView={markdownView}
        onMinimize={onMinimize ? () => onMinimize(id) : null}
        onRenderToolbar={onRenderToolbar}
        onSaveEdit={handleSaveEdit}
        title={title}
        saved={saved || isEditing || savedContent === content}
        setContent={setContent}
        setFilters={setFilters}
        setFontSize={setFontSize}
        setItemIndex={setItemIndex}
        setMarkdownView={setMarkdownView}
        showSaveChangesPrompt={showSaveChangesPrompt}
      >
        {/* tN: always in a fragment, so CardContent isn't mounted again when the warning comes and goes */}
        {isTn ? <>{shownNoteWarning}{cardContent}</> : cardContent}
      </Card>
      {/* rendered once, outside Card, which expects a single child */}
      {TsvDialogs}
      {!!problemsList.length && (
        <ValidationProblemsPopup
          id={`${id}_problems`}
          open={isProblemsPopupOpen}
          onClose={() => setIsProblemsPopupOpen(false)}
          onProblemClick={goToProblem}
          title={translate('validation.problems_title', { reference: `${bookId?.toUpperCase()} ${chapter}:${verse}` })}
          closeLabel={translate('validation.close')}
          problems={problemsList}
        />
      )}
    </>
  )
}

ResourceCard.propTypes = {
  /** default ref for app (e.g. master) */
  appRef: PropTypes.string,
  /** user authentication object */
  authentication: PropTypes.object,
  chapter: PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired,
  classes: PropTypes.object,
  disableFilters: PropTypes.bool,
  disableNavigation: PropTypes.bool,
  errorMessage: PropTypes.string,
  filePath: PropTypes.string,
  /** tWL and tN: lexicon lookup for the words in the quote selector (see useLexicon) */
  getLexiconData: PropTypes.func,
  hideMarkdownToggle: PropTypes.bool,
  id: PropTypes.string,
  languageId: PropTypes.string.isRequired,
  mergeCheck: PropTypes.number, // if this changes, need to recheck merge status
  /** username of the logged in user */
  loggedInUser: PropTypes.string,
  /** function to minimize the card (optional) */
  onMinimize: PropTypes.func,
  /** optional callback if error loading resource, parameter returned are:
   *    ({string} errorMessage, {boolean} isAccessError, {object} resourceStatus)
   *    isAccessError - is true if this was an error trying to access file and could likely be due to network connection problem
   *    resourceStatus - is object containing details about problems fetching resource */
  onResourceError: PropTypes.func,
  /** called with the card's resource id after the card saves an edit */
  onSaved: PropTypes.func,
  /** tWL and tN: language of the original-language verse ('hbo' or 'el-x-koine') */
  originalLanguageId: PropTypes.string,
  /** tWL and tN: verseObjects of the current original-language verse, used to select OrigWords / Quote */
  origVerseObjects: PropTypes.array,
  /** tWL and tN: GL quote suggestions in the quote selector, from useGlQuoteHistory */
  glQuoteHistory: PropTypes.object,
  /** tWL: the GL bibles' books for the list's GL Quote column (the Literal Translation card's book); null
   * while loading, undefined to have translation-helps-rcl load them from master */
  glBooks: PropTypes.array,
  /** tWL and tN: returns the original-language verseObjects for a Reference such as 1:3-4 (or null) */
  getOrigVerseObjectsForRef: PropTypes.func,
  owner: PropTypes.string.isRequired,
  projectId: PropTypes.string.isRequired,
  /** load the resource again (and re-check its branches) each time this changes, e.g. after another card saved */
  reloadCount: PropTypes.number,
  resourceId: PropTypes.string.isRequired,
  selectedQuote: PropTypes.object,
  setCurrentCheck: PropTypes.func,
  /** Set whether changes are saved or not so that the saved changes prompts opens when necessary. */
  setSavedChanges: PropTypes.func,
  server: PropTypes.string.isRequired,
  /** Shows a unsaved changes prompt if there's any. */
  showSaveChangesPrompt: PropTypes.func,
  title: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
  updateTaDetails: PropTypes.func,
  useUserLocalStorage: PropTypes.func,
  verse: PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired,
  viewMode: PropTypes.string,
}
