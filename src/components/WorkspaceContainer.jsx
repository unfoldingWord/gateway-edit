import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import isEqual from 'deep-equal'
import _ from 'lodash'
import { useRouter } from 'next/router'
import { useSnackbar } from 'notistack'
import {
  MinimizedCardsListUI,
  useMinimizedCardsState,
  Workspace,
} from 'resource-workspace-rcl'
import { TrainingState } from 'enhanced-word-aligner-rcl'
import { makeStyles } from '@material-ui/core/styles'
import {
  fixOccurrence,
  getVersesForRef,
  getVersesForRefStr,
  NT_ORIG_LANG,
  NT_ORIG_LANG_BIBLE,
  ORIGINAL_SOURCE,
  OT_ORIG_LANG,
  OT_ORIG_LANG_BIBLE,
  ScriptureCard,
  splitUrl,
  TARGET_LITERAL,
  TARGET_SIMPLIFIED,
  useScripture,
} from 'single-scripture-rcl'
import { DraggableCard, useResourceClickListener } from 'translation-helps-rcl'
import AddScriptureCardDialog from '@components/AddScriptureCardDialog'
import PromptDialog from '@components/PromptDialog'
import ResearchCard from '@components/ResearchCard'
import ResearchLinkCard from '@components/ResearchLinkCard'
import ResourceCard from '@components/ResourceCard'
import {
  delay,
  getElectroniteVersion,
  getElectronVersion,
  getGatewayAppVersion,
  getLatestBibleRepo,
  getResourceBibles,
  isRunningInElectronOrElectronite
} from '@utils/resources'
import { StoreContext } from '@context/StoreContext'
import { BIBLES_ABBRV_INDEX, isNT } from '@common/BooksOfTheBible'
import { getLanguage } from '@common/languages'
import CircularProgress from '@components/CircularProgress'
import {
  addNetworkDisconnectError,
  onNetworkActionButton,
  processNetworkError,
  reloadApp,
} from '@utils/network'
import {
  HTTP_CONFIG,
  LOCAL_NETWORK_DISCONNECTED_ERROR,
  NETWORK_ERROR,
  RETRY
} from '@common/constants'
import NetworkErrorPopup from '@components/NetworkErrorPopUp'
import WordAlignerDialog from '@components/WordAlignerDialog'
import useAddedScriptureCards from '@hooks/useAddedScriptureCards'
import useLexicon from '@hooks/useLexicon'
import useGlQuoteHistory from '@hooks/useGlQuoteHistory'
import useGoToVersePrompt from '@hooks/useGoToVersePrompt'
import useResearchLinks from '@hooks/useResearchLinks'
import useWindowDimensions from '@hooks/useWindowDimensions'
import { translate } from '@utils/lexiconHelpers'
import { DEFAULT_LAYOUT_HEIGHTS, DEFAULT_LAYOUT_WIDTHS } from '@utils/accountLayout'
import { PROBLEMS, SETTINGS_REPO } from '@utils/accountSettings'
import {
  getAddedCardId,
  getDefaultLayoutRows,
  isCardOnDefaultBranch,
  RESEARCH_CARD_ID,
} from '@utils/addedScriptureCards'
import { getBuildId } from '@utils/build'
import { joinVerseObjects } from '@utils/origQuoteHelpers'
import { getLinkType } from '@utils/researchLinks'
import { findResearchRepo } from '@utils/researchRepo'
import {getMonitor} from "@utils/monitor";
import {AuthContext} from "@context/AuthContext";
import ErrorPopup from "@components/ErrorPopUp";

const useStyles = makeStyles(() => ({
  root: {
    display: 'flex',
    flexDirection: 'column',
    padding: 0,
    margin: '0 1px !important',
    height: '100%',
    width: '100%',
    backgroundColor: 'transparent',
  },
  dragIndicator: {},
}))

const wordAlignmentScreenRatio = 0.9
const wordAlignmentMaxHeightPx = 1000
const maximumWaitTime = 15; // time to wait before checking for merge status changes.  Resets on navigation
const OFFLINE_TIMEOUT = 5000; // Move timeout constant outside component

const buildId = getBuildId()

console.log(`Gateway Edit App Version`, buildId)
// Move these handlers outside the component
const handleError = (event) => {
  console.warn(`[WorkspaceContainer] Error:`, {
    message: event.message,
    filename: event.filename,
    lineno: event.lineno,
    colno: event.colno,
    error: event.error?.stack,
  })
}

function WorkspaceContainer() {
  const router = useRouter()
  const classes = useStyles()
  const { enqueueSnackbar } = useSnackbar()
  const [state, _setState] = useState({
    currentVerseReference: null,
    originalScriptureBookObjects: null,
    networkError: null,
    scriptureReference: {},
    wordAlignerStatus: null,
    workspaceReady: false,
    isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  })
  const [checkMergeState, setCheckMergeState] = useState(false)

  const {
    currentVerseReference,
    networkError,
    originalScriptureBookObjects,
    scriptureReference,
    wordAlignerStatus,
    workspaceReady,
    isOnline,
  } = state

  function setState(newState) {
    _setState(prevState => ({ ...prevState, ...newState }))
  }

  const { height } = useWindowDimensions()

  const wordAlignerHeight = useMemo(() => {
    let _height = wordAlignmentScreenRatio * (height || 640) // do sanity check on number

    if (_height > wordAlignmentMaxHeightPx) {
      _height = wordAlignmentMaxHeightPx
    }

    return _height
  }, [height])

  const {
    state: {
      accountLayoutProblem,
      appRef,
      authError,
      authentication,
      bibleReference: {
        bookId, chapter, verse,
      },
      currentLayout,
      enableObsSupport,
      greekRepoUrl,
      hebrewRepoUrl,
      isAccountLayoutReady,
      isAddScriptureCardOpen,
      isResearchCardRequested,
      languageId,
      loggedInUser,
      mainScreenRef,
      mergeCheck,
      owner,
      savedChanges,
      scriptureOwner,
      selectedQuote,
      server,
      supportedBibles,
      taArticle,
      tokenNetworkError, // authentication error
      useUserLocalStorage,
    },
    actions: {
      logout,
      discardUnsavedChanges,
      onReferenceChange,
      setAuthError,
      setCardsLoadingUpdate,
      setCardsLoadingMerge,
      setCardsSaving,
      setGreekRepoUrl,
      setHebrewRepoUrl,
      setIsAddScriptureCardOpen,
      setIsResearchCardRequested,
      setIsWorkspaceOpen,
      setLastError,
      setObsSupport,
      setQuote: _setQuote,
      setSavedChanges,
      setSupportedBibles,
      setTranslate,
      setTokenNetworkError,
      showSaveChangesPrompt,
      updateMergeCheck,
      updateMergeState,
      updateTaDetails,
    },
  } = useContext(StoreContext)

  const {
    addScriptureCard,
    cards: addedScriptureCards,
    findDuplicate,
    getLayout,
    hasResearchCard,
    onLayoutChange,
    removeResearchCard,
    removeScriptureCard,
    restoreLayout,
    showResearchCard,
  } = useAddedScriptureCards()
  const isWorkspaceShown = workspaceReady && isAccountLayoutReady // the cards must open with the layout from the account
  const researchLinks = useResearchLinks()
  const [cardToRemove, setCardToRemove] = useState(null) // { id, title } of an added card, to confirm

  useEffect(() => {
    setIsWorkspaceOpen(isWorkspaceShown)
    return () => setIsWorkspaceOpen(false)
  }, [isWorkspaceShown])

  useEffect(() => {
    if (accountLayoutProblem === PROBLEMS.PUBLIC) {
      enqueueSnackbar(translate('account_layout.public_repo', { repo: SETTINGS_REPO }), { variant: 'warning' })
    } else if (accountLayoutProblem) {
      console.warn(`WorkspaceContainer - the layout is not saved in the account: ${accountLayoutProblem}`)
    }
  }, [accountLayoutProblem])

  const [
    {
      loading, title, content, error,
    },
    clearContent,
  ] = useResourceClickListener({
    owner,
    server,
    ref: appRef,
    taArticle,
    languageId,
    onResourceError,
    httpConfig: HTTP_CONFIG,
  })

  const { actions: { checkUserAuthentication } } = useContext(AuthContext)

  const {
    state: { origlangLexConfig },
    actions: {
      fetchGlossesForChapter, fetchGlossesForVerse, getLexiconData,
    },
  } = useLexicon({
    bookId,
    languageId,
    server,
    owner,
    onOpenArticle: openLexiconArticle,
  })

  /**
   * opens a background article that the lexicon popup links to, in the floating card for research links
   * @param {string} path - of the article in the research repo
   */
  async function openLexiconArticle(path) {
    try {
      const repo = await findResearchRepo(owner, languageId)
      researchLinks.openLink({
        repo, path, type: getLinkType(path), caption: '', fontSize: 100,
      })
    } catch (error) {
      console.warn(`WorkspaceContainer - could not open ${path}`, error)
      enqueueSnackbar(translate('research.error'), { variant: 'error' })
    }
  }

  /**
   * clean up quote before applying
   * @param {object} newQuote
   */
  function setCurrentCheck(newQuote) {
    console.log('newQuote', newQuote)
    let _quote = newQuote ? {
      ...newQuote,
      occurrence: fixOccurrence(newQuote.occurrence),
    } : {}

    if (newQuote && !newQuote.reference) {
      _quote.reference= `${chapter}:${verse}`
    }

    if (!isEqual(selectedQuote, _quote)) {
      _setQuote(_quote)
    }

    if (_quote && !isEqual(_quote.reference, currentVerseReference)){
      setState( { currentVerseReference: _quote.reference })
    }
  }

  /**
   * update word aligner status
   * @param newWordAlignmentStatus
   */
  function setWordAlignerStatus(newWordAlignmentStatus) {
    if (!isEqual(wordAlignerStatus, newWordAlignmentStatus)) {
      setState({ wordAlignerStatus: newWordAlignmentStatus })
    }
  }

  useEffect(()=>{
    // console.log('on reference change:', { chapter, verse, bookId, currentVerseReference })
    const reference = {
      chapter,
      verse,
      bookId,
      projectId: bookId,
    }

    if (currentVerseReference){
      const index = currentVerseReference.indexOf(':')

      if (index >= 0){
        const chapter = currentVerseReference.substring(0,index)
        const verse = currentVerseReference.substring(index + 1)
        reference.chapter = chapter
        reference.verse = verse
      }
    }

    if (!isEqual(reference, scriptureReference)){
      setState({ scriptureReference: reference })

          // only do check if not first verse navigation
          if (scriptureReference && Object.keys(scriptureReference).length) {
            setCheckMergeState(true)
          }
        }
  },[chapter, verse, bookId, currentVerseReference])

  /**
   * in the case of a network error, process and display error dialog
   * @param {string} errorMessage - optional error message returned
   * @param {number} httpCode - http code returned
   */
  function processError(errorMessage, httpCode=0) {
    processNetworkError(errorMessage, httpCode, logout, router, setNetworkError, setLastError )
  }

  /**
   * Updates the state to include the provided network error message or object.
   *
   * @param {string|Object} error - The network error to be set, can be an error message or an error object.
   * @return {void} This method does not return a value.
   */
  function setNetworkError( error ) {
    setState( { networkError: error })
  }

  /**
   * Attempts to recheck the network connectivity and updates the network or merge state accordingly.
   *
   * @param {Error} networkDisconnectError - The error object representing the network disconnection error.
   * @return {void} This function does not return any value.
   */
  async function retryNetworkCheck(networkDisconnectError) {
    setNetworkError(null)
    await delay(1000);
    const networkDisconnectError_ = { ...networkDisconnectError }

    const currentOnline =
      typeof navigator !== 'undefined'
        ? navigator.onLine
        : isOnline

    if (!currentOnline) {
      await delay(1000);
      setNetworkError(networkDisconnectError_)
      return
    }

    setCheckMergeState(true)
  }

  /**
   * Displays a network disconnect error popup with retry functionality.
   *
   * Creates a modal error dialog when the application detects a network disconnection.
   * The dialog provides options to close the error or retry the network connection check.
   *
   * @returns {JSX.Element} An ErrorPopup component configured for network disconnect errors
   */
  function showNetworkDisconnectError() {
    const retryButtonStr = RETRY
    const retryDefault = true // if retry button enabled, make it default button
    const closeButtonDefault = !retryDefault // otherwise close button is default
    const networkDisconnectError = {...networkError}

    return (
      <ErrorPopup
        title={NETWORK_ERROR}
        message={networkError.errorMessage}
        closeButtonDefault={closeButtonDefault}
        hideClose={false}
        onClose={() => { setNetworkError(null) }}
        actionButtonStr={retryButtonStr}
        actionButtonDefault={true}
        onActionButton={() => retryNetworkCheck(networkDisconnectError)}
      />
    )
  }

  /**
   * show either tokenNetworkError or NetworkError for workspace
   * @return {JSX.Element|null}
   */
  function showNetworkError() {
    if (authError) {
      return(
        <ErrorPopup
          title={translate('authentication_error_title')}
          message={translate('authentication_error_message')}
          dimBackground={true}
          hideClose={false}
          onClose={() => {
            setAuthError(false)
          }}
          actionButtonStr={translate('login')}
          onActionButton={() => {
            logout();
            setAuthError(false);
          }}
          actionButton2Str={translate('retry')}
          onActionButton2={() => {
            setAuthError(false);
            setCheckMergeState(true);
          }}
        />)
    } else
    if (tokenNetworkError) { // if we had a token error (authentication) on startup
      if (!tokenNetworkError.router) { // needed for reload of page
        setTokenNetworkError({ ...tokenNetworkError, router }) // make sure router is set
      }
      return (
        <NetworkErrorPopup
          networkError={tokenNetworkError}
          setNetworkError={(error) => {
            setTokenNetworkError(error)
            setNetworkError(null) // clear this flag in case it was also set
          }}
          hideClose={true}
          onRetry={reloadApp}
        />
      )
    } else if (networkError) { // for all other workspace network errors
      const offlineError = (networkError.errorMessage === LOCAL_NETWORK_DISCONNECTED_ERROR)
      if (offlineError) {
        console.log(`showNetworkError() - offline: ${offlineError}`)
        return showNetworkDisconnectError()
      } else {
        return (
          <NetworkErrorPopup
            networkError={networkError}
            setNetworkError={setNetworkError}
            onActionButton={onNetworkActionButton}
            hideClose={false}
            /* show reload if send feedback not enabled */
            onRetry={!networkError.actionButtonText ? reloadApp : null}
          />
        )
      }
    }
    return null
  }

  const [offlineTimer, setOfflineTimer] = useState(null);

  // Use useCallback for the offline handler since it needs access to component state
  const handleOffline = useCallback(() => {
    console.warn('[WorkspaceContainer] Offline');
    setState({ isOnline: false });

    // Clear any existing timer first
    if (offlineTimer) {
      clearTimeout(offlineTimer);
    }

    // Set new timer
    const timer = setTimeout(() => {
      // Pass required parameters to processNetworkError
      processNetworkError(
        'Network connection lost',
        0,
        logout,
        router,
        setNetworkError,
        setLastError
      );
    }, OFFLINE_TIMEOUT);

    setOfflineTimer(timer);
  }, [offlineTimer, logout, router, setNetworkError, setLastError]);

  const handleOnline = () => {
    console.warn('[WorkspaceContainer] Online')
  }

  // Update the online handler to use notistack
  const handleOnlineWithCleanup = useCallback(() => {
    handleOnline();
    setState({ isOnline: true });

    if (offlineTimer) {
      clearTimeout(offlineTimer);
      setOfflineTimer(null);
    }

    enqueueSnackbar('Connection restored', {
      variant: 'success',
      anchorOrigin: {
        vertical: 'bottom',
        horizontal: 'right',
      }
    });
  }, [offlineTimer, enqueueSnackbar]);

  // Effect for event listeners
  useEffect(() => {
    window.addEventListener('error', handleError);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnlineWithCleanup);

    return () => {
      window.removeEventListener('error', handleError);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnlineWithCleanup);

      if (offlineTimer) {
        clearTimeout(offlineTimer);
      }
    };
  }, [handleOffline, handleOnlineWithCleanup, offlineTimer]);

  /**
   * process error and determine if there is a problem with connection to server
   *  if showAnyError is true we display an error popup
   *    the process then is to check if this is server connection problem - if so we display that message, if not we display the error returned
   *  if showAnyError is false (default) we only display an error popup if there is a problem connecting to server
   * @param {string} message - the error message we received fetching a resource
   * @param {boolean} isAccessError - if false then the error type is not one that would be caused by server connection problems
   * @param {number} resourceStatus - status code returned fetching resource
   * @param {object} error - error object for detected error, could be a parsing error, etc.  This will take precedence over message
   * @param {boolean} showAllErrors - if true then always show a popup error message, otherwise just show server error message if we can't talk to server
   */
  function onResourceError(message, isAccessError, resourceStatus, error, showAllErrors = false) {
    if (!networkError ) { // only show if another error not already showing
      if (showAllErrors) {
        console.warn(`[WorkspaceContainer] Errors found:`, { message, isAccessError, resourceStatus, error, showAllErrors })

        processNetworkError(error || message, resourceStatus, logout, router, setNetworkError, setLastError);
      } else {
        console.warn(`[WorkspaceContainer] Errors found:`, { message, isAccessError, resourceStatus, error, showAllErrors })

        if (isAccessError) { // we only show popup for access errors
          addNetworkDisconnectError(error || message, 0, logout, router, setNetworkError, setLastError)
        }
      }
    } else {
      console.warn(`[WorkspaceContainer] Network Error:`, {
        networkError: JSON.parse(JSON.stringify(networkError)),
        message,
        isAccessError,
        resourceStatus,
        error,
        showAllErrors,
      })
    }
  }

  useEffect(() => { // on verse navigation, clear verse spans and selections
    // clear current verse reference and alignments
    setState( { currentVerseReference: null, wordAlignerStatus: null })
  }, [chapter, verse, bookId])

  // asks before going to a verse that the user clicked in the chapter view of a scripture card
  const { onVerseSelect, promptProps: goToVersePromptProps } = useGoToVersePrompt({
    bookId,
    currentReference: scriptureReference,
    discardUnsavedChanges,
    goToVerse: ({ chapter, verse }) => {
      // TRICKY - the cards may be at the verse of a note, so clear it in case the app's own verse doesn't change
      setState({ currentVerseReference: null })
      onReferenceChange(bookId, chapter, verse)
    },
    savedChanges,
    translate,
  })

  const commonScriptureCardConfigs = {
    appRef,
    authentication,
    bookIndex: BIBLES_ABBRV_INDEX[bookId],
    classes,
    getLanguage,
    getLexiconData,
    greekRepoUrl,
    hebrewRepoUrl,
    httpConfig: HTTP_CONFIG,
    isNT,
    loggedInUser,
    mergeCheck,
    onResourceError,
    onVerseSelect,
    originalLanguageOwner: scriptureOwner,
    originalScriptureBookObjects,
    reference: scriptureReference,
    selectedQuote,
    server,
    setCardsLoadingUpdate,
    setCardsLoadingMerge,
    setCardsSaving,
    setSavedChanges,
    setWordAlignerStatus,
    translate,
    updateMergeState,
    useUserLocalStorage,
  }

  // original-language verse(s) for the current reference, used by the tWL and tN cards to
  // select OrigWords / Quote. Null until the original-language book has loaded.
  const twlOriginalLanguageId = isNT(bookId) ? NT_ORIG_LANG : OT_ORIG_LANG
  const twlOrigVerseObjects = useMemo(() => {
    if (!originalScriptureBookObjects || originalScriptureBookObjects.fetchedBook !== bookId || !chapter || !verse) {
      return null
    }
    const verses = getVersesForRef({ chapter, verse }, originalScriptureBookObjects, twlOriginalLanguageId)
    const verseObjectsList = (verses || []).map(verseRef => verseRef?.verseData?.verseObjects).filter(Boolean)
    return verseObjectsList.length ? joinVerseObjects(verseObjectsList) : null
  }, [originalScriptureBookObjects, bookId, chapter, verse, twlOriginalLanguageId])

  /**
   * original-language verse(s) for a TSV row's Reference, such as `1:3` or the range `1:3-4`,
   * so a tN Quote can be checked against every verse of its note
   * @param {string} refStr - <chapter>:<verse or range>
   * @return {object[]|null} verseObjects, or null if the book isn't loaded or there is no such verse
   */
  const getOrigVerseObjectsForRef = useCallback((refStr) => {
    if (!refStr || !originalScriptureBookObjects || originalScriptureBookObjects.fetchedBook !== bookId || /intro/.test(refStr)) {
      return null
    }
    const verses = getVersesForRefStr(refStr, originalScriptureBookObjects, twlOriginalLanguageId)
    const verseObjectsList = (verses || []).map(verseRef => verseRef?.verseData?.verseObjects).filter(Boolean)
    return verseObjectsList.length ? joinVerseObjects(verseObjectsList) : null
  }, [originalScriptureBookObjects, bookId, twlOriginalLanguageId])

  // original-language suggestions for a GL quote in the quote selector (plans/gl-quote-suggestions.md)
  // the book the Literal Translation card has loaded (from the user's edit branch when there is one),
  // for GL quote suggestions; used only while it is the literal bible (ULT/GLT) of the current owner,
  // GL and book, since the user can switch that card to another bible
  const [literalCardBook, setLiteralCardBook] = useState(null)
  // the chapter that the original language card shows, null if it shows only the current verse
  const [originalChapterShown, setOriginalChapterShown] = useState(null)

  // counts the tWL card's saves; the tW Article card loads its own copy of the tWL file, so it
  // loads it again on each change to show added, deleted and changed rows
  const [twlSaveCount, setTwlSaveCount] = useState(0)
  const onTwlSaved = useCallback(() => setTwlSaveCount(count => count + 1), [])
  const literalBookObjects = useMemo(() => {
    const literalId = languageId === 'en' ? 'ult' : 'glt'
    const book = literalCardBook
    const isCurrentLiteral = !!book?.bookObjects &&
      book.resourceId?.toLowerCase() === literalId &&
      book.owner?.toLowerCase() === owner?.toLowerCase() &&
      book.languageId === languageId &&
      book.bookId?.toLowerCase() === bookId?.toLowerCase()
    return isCurrentLiteral ? book.bookObjects : null
  }, [literalCardBook, owner, languageId, bookId])

  // GL books for the tWL list's GL Quote column: the Literal Translation card's book, so the list agrees
  // with the quote selector and follows the user's edit branch (null while it loads). If that card has
  // been switched to another bible, leave it to translation-helps-rcl to load the GL bibles (from master).
  const twlGlBooks = useMemo(() => {
    const literalId = languageId === 'en' ? 'ult' : 'glt'
    if (literalCardBook && literalCardBook.resourceId?.toLowerCase() !== literalId) {
      return undefined
    }
    return literalBookObjects ? [literalBookObjects] : null
  }, [literalCardBook, literalBookObjects, languageId])

  const glQuoteHistory = useGlQuoteHistory({
    username: loggedInUser,
    server,
    owner,
    languageId,
    appRef,
    bookId,
    isNewTestament: isNT(bookId),
    isOrigBookLoaded: !!originalScriptureBookObjects && originalScriptureBookObjects.fetchedBook === bookId,
    literalBookObjects,
    getOrigVerseObjectsForRef,
    token: authentication?.token?.sha1,
  })

  const commonResourceCardConfigs = {
    appRef,
    authentication,
    classes,
    chapter,
    languageId,
    loggedInUser,
    mergeCheck,
    onResourceError,
    owner,
    server,
    verse,
    useUserLocalStorage,
  }

  useEffect(() => {
    setState( { workspaceReady: false })
    setObsSupport(enableObsSupport) // default to enableObsSupport

    /**
     * check for presence of valid OBS repo
     */
    function checkForObsRepo() {
      getResourceBibles({ // fetch OBS resource for GL
        bookId,
        chapter,
        verse,
        resourceId: 'obs',
        owner,
        languageId,
        ref: appRef,
        server,
      }).then(results => {
        const { bibles: projects, resourceLink, httpCode } = results
        let foundObs = false

        if (httpCode) {
          console.warn(`OBS not valid - got invalid http code ${httpCode} ${resourceLink}`)
        } else if (projects?.length > 0) {
          console.log(`found OBS for ${resourceLink}`)
          foundObs = true
        } else {
          console.warn(`OBS not valid - no projects for ${resourceLink}`)
        }
        setObsSupport(foundObs)
      }).catch((e) => {
        console.log(`could not fetch OBS translation for  ${{languageId, owner, server}}`, e)
        setObsSupport(false)
      })
    }

    if (owner && languageId && appRef && server && loggedInUser) {
      enableObsSupport && checkForObsRepo() // if OBS is enabled, check for OBS repo

      /**
       * open the literal bible for current GL to find out which books have content
       */
      getResourceBibles({
        bookId,
        chapter,
        verse,
        // for en GL, we use the ULT translation, other GLs use the GLT
        resourceId: languageId === 'en' ? 'ult' : 'glt',
        owner,
        languageId,
        ref: appRef,
        server,
      }).then(results => {
        const { bibles, resourceLink } = results

        if (bibles?.length) {
          if (!isEqual(bibles, supportedBibles)) {
            console.log(`found ${bibles?.length} bibles`)
            setSupportedBibles(bibles) // TODO blm: update bible refs
          }
        } else {
          console.warn(`no bibles found for ${resourceLink}`)
        }
        setState( { workspaceReady: true })
      }).catch((e) => {
        setState( { workspaceReady: true })
        console.error(`could not fetch literal translation for  ${{languageId, owner, server}}`)
        processError(e.toString())
      })
    }// eslint-disable-next-line
  }, [owner, languageId, appRef, server, loggedInUser])

  useEffect(() => { // run once at initialization
    setTranslate(translate)

    const runningInElectron = isRunningInElectronOrElectronite();
    console.log(`WorkspaceContainer - running in Electron/Electronite: ${runningInElectron}`);
    if (runningInElectron) {
      const electronVersion = getElectronVersion();
      const electroniteVersion = getElectroniteVersion();
      if (electroniteVersion) {
        console.log(`WorkspaceContainer - Electronite version: ${electroniteVersion}`);
        const gatewayAppVersion = getGatewayAppVersion();
        if (gatewayAppVersion) {
          console.log(`WorkspaceContainer - detected running Gateway App version: ${gatewayAppVersion}`);
        }
      } else {
        console.log(`WorkspaceContainer - Electron version: ${electronVersion}`);
      }
    }

    const missingOrignalBibles = !hebrewRepoUrl || !greekRepoUrl

    if (missingOrignalBibles) { // if we don't have a path
      setState( { workspaceReady: false })
      console.log(`WorkspaceContainer - waiting on latest original bible repos`)
    }

    const hebrewPromise = getLatestBibleRepo(server, 'unfoldingWord', 'hbo', 'uhb', processError)
    const greekPromise = getLatestBibleRepo(server, 'unfoldingWord', 'el-x-koine', 'ugnt', processError)

    Promise.all([hebrewPromise, greekPromise]).then( (results) => {
      const [repoHebrew, repoGreek] = results
      let changed = false

      if (repoHebrew && (repoHebrew !== hebrewRepoUrl)) {
        setHebrewRepoUrl(repoHebrew)
        changed = true
      }

      if (repoGreek && (repoGreek !== greekRepoUrl)) {
        setGreekRepoUrl(repoGreek)
        changed = true
      }

      if (missingOrignalBibles && repoHebrew && repoGreek) {
        console.log(`WorkspaceContainer - found original bible repos`)
        setState( { workspaceReady: true })
      } else if (changed) { // force redraw
        console.log(`WorkspaceContainer - original bible repos changed, force reload`)
        setState( { workspaceReady: false })
        setTimeout(() => {
          setState( { workspaceReady: true })
        }, 500)
      }
    })
  }, [])

  const firstCard = (bookId === 'obs') ?
    // if doing OBS, show OBS resource card in place of first scripture card
    {
      title: 'Open Bible Story',
      type: 'resource_card',
      id: 'resource_card_obs',
      resourceId: 'obs',
      projectId: bookId,
      filePath: null,
      loggedInUser: loggedInUser,
      authentication: authentication,
      ...commonResourceCardConfigs,
    }
    :
    // if not doing OBS, show regular first scripture card
    {
      title: 'Literal Translation',
      type: 'scripture_card',
      id: 'scripture_card_0',
      cardNum: 0,
      resource: {
        owner,
        languageId,
        resourceId: TARGET_LITERAL,
        originalLanguageOwner: scriptureOwner,
      },
      ...commonScriptureCardConfigs,
      onBookLoaded: setLiteralCardBook,
    }

  const cards = [
    firstCard,
    {
      title: 'Original Source',
      type: 'scripture_card',
      id: 'scripture_card_1',
      cardNum: 1,
      resource: {
        owner,
        languageId,
        resourceId: ORIGINAL_SOURCE,
        originalLanguageOwner: scriptureOwner,
      },
      ...commonScriptureCardConfigs,
      onChapterViewChange: setOriginalChapterShown,
    },
    {
      title: 'Simplified Translation',
      type: 'scripture_card',
      id: 'scripture_card_2',
      cardNum: 2,
      resource: {
        owner,
        languageId,
        resourceId: TARGET_SIMPLIFIED,
        originalLanguageOwner: scriptureOwner,
      },
      ...commonScriptureCardConfigs,
    },
    {
      title: 'translationNotes',
      type: 'resource_card',
      id: 'resource_card_tn',
      filePath: null,
      resourceId: 'tn',
      projectId: bookId,
      setCurrentCheck: setCurrentCheck,
      selectedQuote: selectedQuote,
      updateTaDetails: updateTaDetails,
      origVerseObjects: twlOrigVerseObjects,
      getOrigVerseObjectsForRef,
      originalLanguageId: twlOriginalLanguageId,
      getLexiconData,
      glQuoteHistory,
      loggedInUser: loggedInUser,
      authentication: authentication,
      setSavedChanges: setSavedChanges,
      showSaveChangesPrompt: showSaveChangesPrompt,
      ...commonResourceCardConfigs,
    },
    {
      title: 'translationAcademy',
      type: 'resource_card',
      id: 'resource_card_ta',
      resourceId: 'ta',
      projectId: taArticle?.projectId ?? bookId,
      filePath: taArticle?.filePath,
      errorMessage: taArticle ? null : 'No article is specified in the current note.',
      loggedInUser: loggedInUser,
      authentication: authentication,
      setSavedChanges: setSavedChanges,
      showSaveChangesPrompt: showSaveChangesPrompt,
      ...commonResourceCardConfigs,
    },
    {
      title: 'translationWords List',
      type: 'resource_card',
      id: 'resource_card_twl',
      viewMode: 'list',
      resourceId: 'twl',
      projectId: bookId,
      filePath: null,
      setCurrentCheck: setCurrentCheck,
      selectedQuote: selectedQuote,
      origVerseObjects: twlOrigVerseObjects,
      getOrigVerseObjectsForRef,
      originalLanguageId: twlOriginalLanguageId,
      getLexiconData,
      glQuoteHistory,
      glBooks: twlGlBooks,
      onSaved: onTwlSaved,
      disableFilters: true,
      disableNavigation: true,
      hideMarkdownToggle: true,
      loggedInUser: loggedInUser,
      authentication: authentication,
      setSavedChanges: setSavedChanges,
      showSaveChangesPrompt: showSaveChangesPrompt,
      ...commonResourceCardConfigs,
    },
    {
      title: 'translationWords Article',
      type: 'resource_card',
      id: 'resource_card_twa',
      viewMode: 'markdown',
      resourceId: 'twl',
      projectId: bookId,
      filePath: null,
      reloadCount: twlSaveCount,
      setCurrentCheck: setCurrentCheck,
      selectedQuote: selectedQuote,
      disableFilters: true,
      loggedInUser: loggedInUser,
      authentication: authentication,
      setSavedChanges: setSavedChanges,
      showSaveChangesPrompt: showSaveChangesPrompt,
      ...commonResourceCardConfigs,
    },
    {
      authentication: authentication,
      filePath: null,
      id: 'resource_card_tq',
      initialFilters: ["Question","Reference","Response"],
      loggedInUser: loggedInUser,
      projectId: bookId,
      resourceId: 'tq',
      setSavedChanges: setSavedChanges,
      showSaveChangesPrompt: showSaveChangesPrompt,
      title: 'translationQuestions',
      type: 'resource_card',
      ...commonResourceCardConfigs,
    },
    // read-only cards added by the user
    ...addedScriptureCards.map(card => ({
      title: card.title,
      type: 'scripture_card',
      id: getAddedCardId(card),
      layoutKey: getAddedCardId(card), // titles might not be unique
      cardNum: card.cardNum,
      readOnly: true,
      isDefaultBranch: isCardOnDefaultBranch(card),
      resource: {
        owner: card.owner,
        languageId: card.languageId,
        resourceId: card.resourceId,
        originalLanguageOwner: scriptureOwner,
      },
      ...commonScriptureCardConfigs,
      appRef: card.ref,
      resourceLink: card.resourceLink,
      server: card.server,
      onRemoveCard: (id, title) => setCardToRemove({ id, title }),
    })),
    ...(hasResearchCard ? [{
      title: translate('research.title'),
      type: 'research_card',
      id: RESEARCH_CARD_ID,
      layoutKey: RESEARCH_CARD_ID,
      bookId,
      chapter,
      classes,
      languageId,
      onOpenLink: researchLinks.openLink,
      onRemoveCard: (id, title) => setCardToRemove({ id, title }),
      owner,
      translate,
      useUserLocalStorage,
      verse,
    }] : []),
  ]

  const {
    visibleCards, minimizedCards, maximizeCard,
  } = useMinimizedCardsState({
    cards, setCurrentLayout: restoreLayout, currentLayout, useUserLocalStorage,
  })

  useEffect(() => { // the user chose Add Research Card in the menu
    if (isResearchCardRequested && workspaceReady) {
      setIsResearchCardRequested(false)

      if (minimizedCards.some(({ id }) => id === RESEARCH_CARD_ID)) {
        maximizeCard(RESEARCH_CARD_ID)
      }
      showResearchCard()
    }
  }, [isResearchCardRequested, workspaceReady])

  const visibleAddedCount = visibleCards.filter(({ readOnly, type }) => readOnly || type === 'research_card').length
  const addedCardRows = getDefaultLayoutRows(visibleAddedCount)

  const isNewTestament = isNT(bookId)
  const originalLanguageId = isNewTestament ? NT_ORIG_LANG : OT_ORIG_LANG
  const originalScripture = {
    reference: {
      bookId,
      chapter,
      verse,
    },
    isNT: () => isNT(bookId),
    resource: {
      owner: 'unfoldingWord',
      originalLanguageOwner: 'unfoldingWord',
      languageId: originalLanguageId,
      resourceId: ORIGINAL_SOURCE,
    },
    getLanguage: () => ({ direction: isNewTestament ? 'ltr' : 'rtl' }),
  }

  const config = {
    server,
    ...HTTP_CONFIG,
  }

  const { resourceLink: origResourceLink } = useMemo(() => splitUrl(isNewTestament ? greekRepoUrl : hebrewRepoUrl), [isNewTestament, greekRepoUrl, hebrewRepoUrl])

  const originalScriptureResults = useScripture({
    ...originalScripture,
    config,
    readyForFetch: !!bookId && !!server,
    resource: {
      ...originalScripture.resource,
      resourceId: isNewTestament ? NT_ORIG_LANG_BIBLE : OT_ORIG_LANG_BIBLE,
      projectId: isNewTestament ? NT_ORIG_LANG_BIBLE : OT_ORIG_LANG_BIBLE,
      ref: appRef,
    },
    resourceLink: origResourceLink,
    wholeBook: true,
  })

  /**
   * Handles the validation checks for login and potential merge conflicts.
   * This method verifies the user's login status and updates the merge check status.
   * If login verification fails, it sets an authentication error.
   * The monitor is reset regardless of the verification outcome.
   *
   * @return {void} This method does not return a value.
   */
  async function mergeValidationCheck() {
    const navigatorDefined = navigator !== undefined;
    let offline_ = !isOnline
    if (!navigatorDefined) {
      console.log(`WorkspaceContainer.mergeValidationCheck - navigator not Defined`);
    } else { // navigator defined
      offline_ = !navigator.onLine
    }

    if (offline_) {
      console.log(`WorkspaceContainer.mergeValidationCheck - navigator not online`);
      return;
    }

    const results = await checkUserAuthentication()

    const monitor = getMonitor();
    monitor.reset();

    if (results.otherError) {
      console.log(`WorkspaceContainer.mergeValidationCheck - networking problem, could not validate login`);
    } else
    if (results.authenticated) {
      console.log(`WorkspaceContainer.mergeValidationCheck - valid login auth, check for merge conflicts mergeCheck = ${mergeCheck}`);
      updateMergeCheck();
    } else { // response not authenticated
      console.log(`WorkspaceContainer.mergeValidationCheck - failed verifyLogin=`, results);
      setAuthError(true);
    }
  }

useEffect(() => {
  if (!checkMergeState) return

  let cancelled = false

  const runCheck = async () => {
    await mergeValidationCheck()
    if (!cancelled) {
      setCheckMergeState(false)
    }
  }

  runCheck()

  return () => {
    cancelled = true
  }
}, [checkMergeState])

  /**
   * Handles timeout callback logic for managing app inactivity and login validation.
   *
   * @param {number} actualTimerElapsedMin - The number of minutes the application has been unpaused.
   * @param {number} minSinceMonitorStart - The number of minutes since the last login validation occurred.
   * @return {void} This method does not return any value.
   */
  function timeoutCallback(actualTimerElapsedMin, minSinceMonitorStart) {
    console.log(`WorkspaceContainer.timeoutCallback - app unpaused ${actualTimerElapsedMin} minutes, elapsedTimeSinceValidation is ${minSinceMonitorStart}`);
    setCheckMergeState(true);
  }

  /**
   * Effect hook that manages cleanup when component unmounts.
   */
  useEffect(() => {
    return () => {
      getMonitor().stop()
    }
  }, [])

  /**
   * Effect hook that loads and caches original scripture book data.
   *
   * When original scripture data is fetched, this effect:
   * - Validates that the loaded book matches the currently selected book
   * - Updates the component state with the original scripture book objects
   * - Initializes the Monitor singleton for tracking user activity and session validation
   *
   * The Monitor is started once when book data is first available and handles:
   * - Detecting when the app resumes from sleep/pause
   * - Triggering login verification after inactivity periods
   *
   * @dependency originalScriptureResults?.bookObjects - Triggers when original scripture data changes
   */
  useEffect(() => {
    let _originalScriptureBookObjects = null
    const scriptureBookId = originalScriptureResults?.reference?.bookId
    const fetchedBook = originalScriptureResults?.fetchedBook
    const sameBook = fetchedBook === bookId
    const bookObjects = originalScriptureResults?.bookObjects;
    let updateObjects = true;

    if (sameBook) {
      if (bookObjects) {
        _originalScriptureBookObjects = {
          ...bookObjects,
          bookId: scriptureBookId,
          fetchedBook,
          languageId: originalLanguageId,
        }
        console.log(`WorkspaceContainer - using original book objects for ${scriptureBookId}`)
        updateObjects = true;
      }
    } else { // if not same book
      if (bookObjects) {
        console.warn(`WorkspaceContainer - wrong book loaded: scriptureBookId=${scriptureBookId} & fetchedBook=${fetchedBook}, expected ${bookId} ignoring`)
        updateObjects = false;
        if (_originalScriptureBookObjects?.fetchedBook !== bookId) {
          // if we haven't yet got the original language for book, intitiate a fetch
          console.warn(`WorkspaceContainer - re fetching ${bookId}`)
          originalScriptureResults?.reloadResource()
        }
      }
    }

    if (updateObjects) {
      setState({originalScriptureBookObjects: _originalScriptureBookObjects})
    }

    if(bookObjects) {
      const monitor = getMonitor()
      if (!monitor.initialized()) {
        console.log(`WorkspaceContainer - initializing Monitor`)
        monitor.start(timeoutCallback, maximumWaitTime)
      }
    }
  }, [originalScriptureResults?.bookObjects])


  /**
   * Effect hook that pre-caches lexicon glosses for the current verse reference.
   *
   * When the scripture reference changes, this effect:
   * - Retrieves all verse objects for the current reference from the original scripture book
   * - Iterates through each verse's verseObjects sequentially
   * - Fetches and caches glosses/lexicon data for each word in the original language
   *
   * This pre-caching improves performance by loading lexicon data ahead of time,
   * so it's available immediately when users interact with original language words.
   *
   * @dependency scriptureReference - Triggers when user navigates to a different verse
   * @dependency originalScriptureBookObjects - Triggers when original scripture data loads
   * @dependency originalLanguageId - Triggers when switching between Hebrew/Greek contexts
   * @dependency origlangLexConfig - Triggers when the lexicon is found, which can be after the verse is loaded
   */
  useEffect(() => { // pre-cache glosses on verse change
    const fetchGlossDataForVerse = async () => {
      const verses = getVersesForRef(scriptureReference, originalScriptureBookObjects, originalLanguageId)

      if (verses?.length) {
        for (const verseReference of verses) {
          const origVerseObjects = verseReference?.verseData?.verseObjects

          if (origVerseObjects) {
            // eslint-disable-next-line no-await-in-loop
            await fetchGlossesForVerse(origVerseObjects, originalLanguageId)
          }
        }
      }
    }

    if (originalScriptureBookObjects && scriptureReference?.projectId) {
      fetchGlossDataForVerse()
    }
  }, [scriptureReference, originalScriptureBookObjects, originalLanguageId, origlangLexConfig])

  useEffect(() => { // also cache glosses for the chapter that the original language card shows
    const chapterVerses = originalChapterShown && originalScriptureBookObjects?.chapters?.[originalChapterShown]
    const verseObjects = chapterVerses && Object.values(chapterVerses).flatMap(verse => verse?.verseObjects || [])
    fetchGlossesForChapter(verseObjects || null, originalLanguageId)
  }, [originalChapterShown, originalScriptureBookObjects, originalLanguageId, origlangLexConfig])

  return (
    (!isWorkspaceShown) ? // Do not render workspace until user logged in and we have user settings
      <>
        {showNetworkError()}
        <CircularProgress size={180} />
      </>
      :
      <>
        <MinimizedCardsListUI minimizedCards={minimizedCards} maximizeCard={maximizeCard}/>
        {loading || content || error ?
          <DraggableCard
            open
            error={error}
            title={title}
            loading={loading}
            content={content}
            onClose={() => clearContent()}
            workspaceRef={mainScreenRef}
          />
          :
          null
        }
        <Workspace
          rowHeight={25}
          layout={getLayout(visibleCards)}
          classes={classes}
          gridMargin={[10, 10]}
          onLayoutChange={(_layout, layouts) => {
            onLayoutChange(layouts)
          }}
          layoutWidths={[
            ...DEFAULT_LAYOUT_WIDTHS,
            ...addedCardRows.widths,
          ]}
          layoutHeights={[...DEFAULT_LAYOUT_HEIGHTS, ...addedCardRows.heights]}
          minW={3}
          minH={4}
          breakpoints={{
            lg: 900,
            sm: 680,
            xs: 300,
          }}
          columns={{
            lg: 12,
            sm: 6,
            xs: 3,
          }}
        >
          {
            _.map(visibleCards, (cardProps) => {
              if (cardProps.type === 'scripture_card') {
                return <ScriptureCard key={cardProps.layoutKey || cardProps.title} {...cardProps} />
              }

              if (cardProps.type === 'research_card') {
                return <ResearchCard key={cardProps.layoutKey} {...cardProps} />
              }
              return <ResourceCard key={cardProps.title} {...cardProps} />
            })
          }
        </Workspace>
        <AddScriptureCardDialog
          open={isAddScriptureCardOpen}
          onClose={() => setIsAddScriptureCardOpen(false)}
          onAdd={addScriptureCard}
          findDuplicate={findDuplicate}
          isHidden={cardId => minimizedCards.some(({ id }) => id === cardId)}
          originalLanguageOwner={scriptureOwner}
          reference={{ bookId, chapter, verse }}
          translate={translate}
        />
        {/* outside the Workspace, so that dragging it doesn't drag the card that it was opened from */}
        {researchLinks.link && (
          <ResearchLinkCard
            canGoBack={researchLinks.canGoBack}
            link={researchLinks.link}
            onBack={researchLinks.goBack}
            onClose={researchLinks.close}
            onOpenLink={researchLinks.openLink}
            translate={translate}
            useUserLocalStorage={useUserLocalStorage}
          />
        )}
        {goToVersePromptProps && <PromptDialog {...goToVersePromptProps} />}
        {cardToRemove && (
          <PromptDialog
            open
            title={translate('remove_scripture.title')}
            content={translate('remove_scripture.confirm', { title: cardToRemove.title })}
            noText={translate('remove_scripture.cancel')}
            yesText={translate('remove_scripture.remove')}
            onClose={() => setCardToRemove(null)}
            onNo={() => setCardToRemove(null)}
            onYes={() => {
              if (cardToRemove.id === RESEARCH_CARD_ID) {
                removeResearchCard()
                researchLinks.close()
              } else {
                removeScriptureCard(cardToRemove.id)
              }
              setCardToRemove(null)
            }}
            translate={translate}
          />
        )}
        <TrainingState.TrainingStateProvider
          translate={translate}
          verbose={true}>
          <WordAlignerDialog
            alignerStatus={wordAlignerStatus}
            wordAlignerMaxHeight={wordAlignerHeight}
            translate={translate}
            getLexiconData={getLexiconData}
            owner={owner}
          />
        </TrainingState.TrainingStateProvider>

        {(authError || tokenNetworkError || networkError) &&
          <>
            {showNetworkError()}
          </>
        }
      </>
    )
  }

export default WorkspaceContainer
