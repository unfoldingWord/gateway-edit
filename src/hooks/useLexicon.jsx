import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import isEqual from 'deep-equal'
import { getFilesFromRepoZip, useRepository } from 'gitea-react-toolkit'
import { core } from 'scripture-resources-rcl'
import { isNT } from '@common/BooksOfTheBible'
import { delay } from '@utils/resources'
import {
  addBriefToLongGloss,
  extractGlossesFromRepoZip,
  fetchFromGlossesStore,
  fetchLexiconReleasedAt,
  getMissingEntryIds,
  getOriginalLanguageStr,
  findBestLexicon,
  removeFromGlossesStore,
  removeOtherLexiconVersions,
  saveLexiconReleasedAt,
  saveToGlossesStore,
  translate,
} from '@utils/lexiconHelpers'
import { getLexiconMessageKey, getLexiconPopupData } from '@utils/lexiconPopup'
import { createTaskQueue } from '@utils/taskQueue'

/**
 * Finds, downloads and caches the original-language lexicons (Greek for NT books, Hebrew for OT books)
 *    and provides glosses for Strong's numbers.
 *
 * Loading happens in these steps, each started by the one before:
 *    1. find: when languageId, owner or server changes, initLexiconForTestament() searches DCS for the best
 *       lexicon repo for each testament, starting with owner (see findBestLexicon), and saves its config in
 *       greekLexConfig / hebrewLexConfig.
 *    2. read repo: useRepository() (gitea-react-toolkit) reads the repo for the current testament's config
 *       from the DCS API and passes it to onRepository(), which saves it in `repository`.
 *    3. download: loadLexiconDataForRepo() checks whether the repo zip is already in IndexedDB (zip-store) and
 *       is up to date (the release's publish date matches the one saved with it); if not, it removes the
 *       old zip and glosses and downloads the zip with lexiconProps.actions.storeZip(). Zips and glosses of
 *       other versions of the repo are removed once the new one is loaded. It then loads the
 *       glosses already extracted from the gloss cache and sets lexCacheInit.
 *    4. glosses: fetchGlossesForVerse() saves the Strong's numbers of the current verse, and
 *       fetchGlossesForStrongsNumbers() extracts their glosses from the stored zip into lexiconGlossesRef
 *       and the gloss cache. getLexiconData() then reads them from lexiconGlossesRef.
 *
 * Storage (both in IndexedDB, so they survive page reloads):
 *    - zip-store: the lexicon release zips, keyed by `server/owner/repo/archive/tag.zip`
 *      (managed by gitea-react-toolkit)
 *    - gloss-store: the glosses extracted so far, keyed by `server/owner/languageId_repoResourceId/ref`
 *      (see getGlossesCachePath), and the release's publish date, under that key + `|released_at`
 *
 * @param {object} props
 * @param {string} props.bookId - current book id (e.g. 'tit'), used to select the NT or OT lexicon
 * @param {string} props.languageId - language of the lexicon to look for (falls back to en)
 * @param {string} props.server - DCS server URL
 * @param {string} [props.owner] - DCS organization to look for the lexicon in first (the app's current owner);
 *    test_org when not given
 * @param {function} [props.onOpenArticle] - (path) => opens a background article that a sense links to, such as
 *    `articles/realia-6.6.md` in the research repo. The latest one given is used.
 * @return {{
 *   state: {
 *     repository: object|null,
 *     greekLexConfig: object|null,
 *     hebrewLexConfig: object|null,
 *     origlangLexConfig: object|null,
 *   },
 *   actions: {
 *     fetchGlossesForChapter: function(object[], string): void,
 *     fetchGlossesForStrongsNumbers: function(string[]): Promise<void>,
 *     fetchGlossesForVerse: function(object[], string): Promise<void>,
 *     getLexiconData: function(string, string|number, object=): object,
 *     setGreekLexConfig: function(object|null): void,
 *     setHebrewLexConfig: function(object|null): void,
 *   },
 * }}
 */
export default function useLexicon({
  bookId,
  languageId,
  server,
  owner,
  onOpenArticle,
}) {
  const [greekError, setGreekError] = useState(null)
  const [hebrewError, setHebrewError] = useState(null)
  const [repository, setRepository] = useState(null)
  const [lexCacheInit, setLexCacheInit] = useState(false)
  const lexiconGlossesRef = useRef(null)
  /** entries that were looked up and are not in the lexicon, as `<lexKey>/<entry id>` */
  const missingEntriesRef = useRef(new Set())
  const [fetchingLexicon, setFetchingLexicon] = useState(false)
  const [fetchingGlosses, setFetchingGlosses] = useState(false)
  const [greekLexConfig, setGreekLexConfig] = useState(null)
  const [hebrewLexConfig, setHebrewLexConfig] = useState(null)
  const [strongsNumbersInVerse, setStrongsNumbersInVerse] = useState(null)
  /** strongs numbers of the chapter that the original language card shows, null if it shows only the current verse */
  const [strongsNumbersInChapter, setStrongsNumbersInChapter] = useState(null)
  /** gloss fetches run one at a time, since each adds to the same stored glosses */
  const [addGlossTask] = useState(() => createTaskQueue(setFetchingGlosses))

  const isNT_ = isNT(bookId)

  /** lexicon config for the current book's testament (greekLexConfig or hebrewLexConfig), null until found */
const origlangLexConfig = useMemo(() => getOriginalLanguageConfig(), [greekLexConfig, hebrewLexConfig, isNT_])

  /** name of the current lexicon repo, e.g. `en_ugl`, null until a lexicon is found */
  const lexRepoName = origlangLexConfig ? `${origlangLexConfig.languageId}_${origlangLexConfig.repoResourceId}` : null
  /** e.g. `unfoldingWord/en_ugl`, null until a lexicon is found */
  const lexRepoFullName = origlangLexConfig ? `${origlangLexConfig.owner}/${lexRepoName}` : null
  /** gloss-store key of the current lexicon (`server/owner/repo/ref`, see getGlossesCachePath), null until found */
  const lexKey = origlangLexConfig ? getGlossesCachePath() : null
  // the current values, for async code to check that the lexicon it is working on is still the current one
  const lexKeyRef = useRef(lexKey)
  lexKeyRef.current = lexKey
  const lexRepoFullNameRef = useRef(lexRepoFullName)
  lexRepoFullNameRef.current = lexRepoFullName
  /** the repository loadLexiconDataForRepo() last started loading, so each repository is loaded once */
  const loadedRepositoryRef = useRef(null)
  /** lexKey when the reset effect below last ran */
  const prevLexKeyRef = useRef(lexKey)

  // gitea-react-toolkit: while `repository` is null, reads the repo named lexRepoFullName from the DCS API and
  // passes it to onRepository(). Its actions (storeZip, fileFromZip) work on the zip of `repository`.
  const lexiconProps = useRepository({
    full_name: lexRepoFullName,
    branch: origlangLexConfig?.ref,
    config: origlangLexConfig,
    repository,
    onRepository,
  })

  /**
   * get the lexicon config for the testament of the current book
   * @return {object|null} greekLexConfig for NT books, hebrewLexConfig for OT books
   */
  function getOriginalLanguageConfig() {
    const origlangLexConfig = isNT_ ? greekLexConfig : hebrewLexConfig
    return origlangLexConfig
  }

  /**
   * save the lexicon error for a testament
   * @param {string|null} error - error message, or null to clear the error
   * @param {boolean} [isNT=isNT_] - true for the Greek lexicon, false for the Hebrew lexicon
   */
  function setOrigLangError(error, isNT = isNT_) {
    if (isNT) {
      setGreekError(error)
    } else {
      setHebrewError(error)
    }
  }

  /**
   * get the lexicon error for the testament of the current book
   * @return {string|null}
   */
  function getOrigLangError() {
    if (isNT_) {
      return greekError
    } else {
      return hebrewError
    }
  }

  // when another lexicon repo is found (the owner, language or server changed), clear the repo and glosses so
  // useRepository reads the new repo and loadLexiconDataForRepo() loads it. TRICKY: useRepository only reads a
  // repo while `repository` is null. strongsNumbersInVerse and strongsNumbersInChapter are kept, so their glosses
  // are loaded from the new lexicon once it is ready.
  useEffect(() => {
    const prevLexKey = prevLexKeyRef.current
    prevLexKeyRef.current = lexKey

    if (prevLexKey && lexKey !== prevLexKey) {
      setRepository(null)
      lexiconGlossesRef.current = null
      setLexCacheInit(false)
    }
  }, [lexKey])

  // when the testament changes, clear the repo and glosses so the other testament's lexicon is loaded
  useEffect(() => {
    // console.log(`useLexicon: bible ${bookId} changed testament ${isNT_}`)
    setRepository(null) // clear lexicon repo so it's reloaded after testament change
    setStrongsNumbersInVerse(null)
    setStrongsNumbersInChapter(null)
    lexiconGlossesRef.current = null
    setLexCacheInit(false)
  }, [isNT_])

  /**
   * callback for when useRepository has read the lexicon repo. Saves the repo only when it has a branch,
   *    is the current lexicon repo (lexRepoFullName, so a read started before the lexicon changed is ignored)
   *    and its URL differs from the current repo; saving it starts loadLexiconDataForRepo(), which downloads
   *    the repo zip if it is not stored yet.
   * @param {object} repo - repo data from the DCS API, with the branch added by useRepository
   */
  function onRepository(repo) {
    if ( repo?.branch && isCurrentLexiconRepo(repo) && (repo?.html_url !== repository?.html_url)) {
      // console.log(`useLexicon.onRepository(): url changed to ${repo?.html_url} from ${repository?.html_url}`, repo)
      setRepository(repo)
    }
  }

  /**
   * check that a repo from useRepository is the current lexicon repo
   * @param {object} repo - repo data from the DCS API
   * @return {boolean}
   */
  function isCurrentLexiconRepo(repo) {
    const fullName = lexRepoFullNameRef.current
    return !!fullName && repo?.full_name?.toLowerCase() === fullName.toLowerCase()
  }

  /**
   * convert status/error message to gloss format so it can be shown in place of a gloss
   * @param {string} message - with the technical details
   * @param {string|number} entryId - lexicon entry id that was looked up
   * @return {{brief: string, long: string, popup: { text: string }}} popup has the message that the user sees
   */
  function messageToGloss(message, entryId) {
    const messageKey = getLexiconMessageKey({
      error: getOrigLangError(),
      isLoading: !getOriginalLanguageConfig() || !repository || fetchingLexicon || !lexCacheInit || fetchingGlosses,
      isMissing: missingEntriesRef.current.has(`${lexKey}/${entryId}`),
    })
    return {
      brief: message,
      long: message,
      popup: { text: translate(messageKey) },
    }
  }

  /**
   * get a message explaining why a gloss is not available: the lexicon error if there is one, otherwise the
   *    loading stage that has not finished yet
   * @param {string} defaultMessage - message to use if lexicon is loaded and there is no error
   * @param {string|number} entryId - strongs number that was looked up (currently unused)
   * @return {string}
   */
  function getReasonForLexiconFailure(defaultMessage, entryId) {
    const error = getOrigLangError()
    let message = defaultMessage

    if (error) {
      message = `### ERROR: ${error}`
    } else if (!getOriginalLanguageConfig()) {
      message = `Not ready - searching for lexicon`
    } else if (!repository) {
      message = `Not ready - loading lexicon repo data`
    } else if (fetchingLexicon) {
      message = `Not ready - fetching lexicon repo`
    } else if (!lexCacheInit || fetchingGlosses) {
      message = `Not ready - initializing glosses`
    }
    // console.log(`useLexicon.getLexiconData: gloss not loaded for ${entryId}`, message)
    return message
  }

  /**
   * get what to show in place of a gloss that is not available
   * @param {string} defaultMessage - message to use if lexicon is loaded and there is no error
   * @param {string|number} entryId - lexicon entry id that was looked up
   * @return {object} see messageToGloss
   */
  function getMessageGloss(defaultMessage, entryId) {
    return messageToGloss(getReasonForLexiconFailure(defaultMessage, entryId), entryId)
  }

  // getMessageGloss() of the latest render, so getLexiconData (which keeps the same identity for the cards that
  // hold it) reports the current error and loading state rather than the first render's
  const getMessageGlossRef = useRef(getMessageGloss)
  getMessageGlossRef.current = getMessageGloss
  const bookIdRef = useRef(bookId)
  bookIdRef.current = bookId
  const onOpenArticleRef = useRef(onOpenArticle)
  onOpenArticleRef.current = onOpenArticle

  /**
   * external function to get a gloss from the glosses loaded so far (lexiconGlossesRef). Does not fetch - if
   *    the gloss is not loaded yet, the gloss returned is a status or error message (see messageToGloss),
   *    worked out from the current state. The function stays the same across renders.
   *    Call fetchGlossesForVerse() or fetchGlossesForStrongsNumbers() first to load glosses.
   * @param {string} lexiconId - lexicon to search (ugl or uhl); only used as a key in the result, the gloss
   *    is looked up in the current testament's lexicon
   * @param {string|number} entryId - lexicon entry id: the strongs number as a number. Greek drops the extra
   *    last digit (5 for G00050), Hebrew does not (430 for H0430). See lexiconEntryIdFromStrongs in tc-ui-toolkit
   * @param {object} [reference] - { chapter, verse } of the word in the current book, to find the sense listed for it
   * @return {object} gloss in format `{ [lexiconId]: { [entryId]: gloss } }`, with `brief` put before the text
   *    in `long` for display (see addBriefToLongGloss), and `popup` with what the lexicon popup shows (see
   *    getLexiconPopupData) and `onOpenArticle(path)`, if it was given to the hook. For a status or error message, `popup` has only `text`.
   */
  const getLexiconData = useCallback((lexiconId, entryId, reference = {}) => {
    let gloss = null

    if (lexiconGlossesRef.current && entryId) {
      gloss = lexiconGlossesRef.current[entryId.toString()]

      if (!gloss) { // show reason we can't find gloss
        const defaultMessage = `### ERROR: Gloss not found`
        gloss = getMessageGlossRef.current(defaultMessage, entryId)
      } else {
        gloss = {
          ...addBriefToLongGloss(gloss),
          popup: {
            ...getLexiconPopupData(gloss, { bookId: bookIdRef.current, ...reference }),
            onOpenArticle: onOpenArticleRef.current && (path => onOpenArticleRef.current(path)),
          },
        }
      }
    } else { // show error or reason glosses are not loaded
      const defaultMessage = `Not ready - glosses not yet available`
      // console.log(`useLexicon.getLexiconData - lexiconId ${lexiconId}, lexiconGlossesRef.current.length = ${lexiconGlossesRef.current?.length}`)
      gloss = getMessageGlossRef.current(defaultMessage, entryId)
    }
    return { [lexiconId]: { [entryId]: gloss } }
  }, [])

  /**
   * save updated lexicon glosses in lexiconGlossesRef and in IndexedDB (gloss-store), under
   *    getGlossesCachePath()
   * @param {object} newLexiconGlosses - glosses keyed by lexicon entry id (e.g. 5 for G00050)
   * @return {Promise<void>}
   */
  async function updateLexiconGlosses(newLexiconGlosses) {
    // console.log(`useLexicon.updateLexiconGlosses -`, newLexiconGlosses)
    lexiconGlossesRef.current = newLexiconGlosses
    await saveToGlossesStore(getGlossesCachePath(), newLexiconGlosses)
  }

  /**
   * get the files from the lexicon repo zip stored in IndexedDB (zip-store). Does not download: if the zip is
   *    not stored, the result is undefined.
   * @return {Promise<object|undefined>} JSZip files of the repo, keyed by path
   */
  async function getFilesFromCachedLexicon() {
    const files = await getFilesFromRepoZip({
      owner: origlangLexConfig.owner,
      repo: lexRepoName,
      branch: origlangLexConfig.ref,
      config: { server: origlangLexConfig.server },
    })
    return files
  }

  /**
   * used to preload glosses for a list of strongs numbers (useful to do as verse is loaded). Starts from the
   *    glosses in the gloss cache, extracts any that are missing from the stored lexicon repo zip, and puts
   *    them in lexiconGlossesRef (and in the gloss cache if any were added). Does not download the zip:
   *    loadLexiconDataForRepo() does that. If a fetch is already in progress, it runs after that one. Does nothing
   *    if no lexicon config is loaded. If the lexicon changes before it finishes, the glosses it extracted are
   *    dropped. Errors (such as IndexedDB failures) are logged, and later fetches still run.
   * @param {string[]} strongs - strongs numbers to look up
   * @return {Promise<void>}
   */
  const fetchGlossesForStrongsNumbers = useCallback(async (strongs) => {
    if (!strongs?.length || !origlangLexConfig) {
      return
    }

    const fetchLexKey = getGlossesCachePath()

    try {
      await addGlossTask(async () => {
        if (lexKeyRef.current !== fetchLexKey) { // the lexicon changed while this was waiting
          return
        }

        const newLexiconWords = (await fetchFromGlossesStore(fetchLexKey)) || {}
        const isKnownMissing = entryId => missingEntriesRef.current.has(`${fetchLexKey}/${entryId}`)
        let modified = false

        // unzipping the lexicon is slow, so only do it if there is something to look up
        if (!getMissingEntryIds(strongs, newLexiconWords).every(isKnownMissing)) {
          const files = await getFilesFromCachedLexicon()
          modified = await extractGlossesFromRepoZip(lexRepoName, origlangLexConfig, strongs, newLexiconWords, files)

          if (files && Object.keys(files).length) { // the lexicon could be read
            getMissingEntryIds(strongs, newLexiconWords)
              .forEach(entryId => missingEntriesRef.current.add(`${fetchLexKey}/${entryId}`))
          }
        }

        if (lexKeyRef.current !== fetchLexKey) {
          // console.log('useLexicon.fetchGlossesForStrongsNumbers: lexicon changed, dropping glosses for', fetchLexKey)
        } else if (modified) {
          await updateLexiconGlosses(newLexiconWords)
          // console.log('useLexicon.fetchGlossesForStrongsNumbers: lexicon words updated, length', Object.keys(newLexiconWords).length)
        } else {
          lexiconGlossesRef.current = newLexiconWords
        }
      })
    } catch (e) {
      console.warn(`useLexicon.fetchGlossesForStrongsNumbers: exception thrown`, e)
    }
  }, [
    addGlossTask,
    origlangLexConfig,
    fetchFromGlossesStore,
    getGlossesCachePath,
    getFilesFromCachedLexicon,
    extractGlossesFromRepoZip,
    lexRepoName,
    updateLexiconGlosses,
    lexiconGlossesRef,
  ])

  /**
   * called to prefetch all the lexicon data for a verse. Does nothing if languageId is not the original
   *    language of the current lexicon. Saves the verse's strongs numbers, and fetches their glosses now
   *    if glosses are already loaded (otherwise they are fetched once the lexicon cache is initialized).
   * @param {object[]} verseObjects - verse objects of original language verse
   * @param {string} languageId - language of the verse (e.g. 'el-x-koine' or 'hbo')
   * @return {Promise<void>}
   */
  // TRICKY: must come after fetchGlossesForStrongsNumbers, since that const is read in the dependency list
  // while rendering
  const fetchGlossesForVerse = useCallback(async (verseObjects, languageId) => {
    if (origlangLexConfig?.origLangId !== languageId) {
      return
    }

    if (origlangLexConfig && verseObjects?.length) {
      // console.log(`useLexicon.fetchGlossesForVerse - language ${languageId}, ${verseObjects?.length} verseObjects`)
      const wordObjects = core.getWordObjects(verseObjects)

      if (wordObjects?.length) {
        const strongs = core.getStrongsList(wordObjects)

        // check if already prefetching this list
        if (strongs?.length && !isEqual(strongs, strongsNumbersInVerse)) {
          // console.log(`useLexicon.fetchGlossesForVerse - found strongs numbers in verses`, strongs)
          setStrongsNumbersInVerse(strongs)

          if (lexiconGlossesRef.current && Object.keys(lexiconGlossesRef.current).length) {
            // console.log(`useLexicon.fetchGlossesForVerse - loading strongs numbers`)
            await fetchGlossesForStrongsNumbers(strongs)
          }
        } else if (!strongs?.length) {
          console.log(`useLexicon.fetchGlossesForVerse - no strongs numbers found`)
        }
      }
    }
  }, [origlangLexConfig, strongsNumbersInVerse, lexiconGlossesRef, fetchGlossesForStrongsNumbers])

  /**
   * called to load the lexicon data for the chapter that the original language card shows, after the current verse's.
   *    Does nothing if languageId is not the original language of the current lexicon. Saves the chapter's strongs
   *    numbers, and their glosses are fetched once the lexicon cache is initialized.
   * @param {object[]|null} verseObjects - verse objects of the whole chapter, or null if it isn't shown
   * @param {string} languageId - language of the chapter (e.g. 'el-x-koine' or 'hbo')
   */
  const fetchGlossesForChapter = useCallback((verseObjects, languageId) => {
    if (!verseObjects) {
      setStrongsNumbersInChapter(null)
    } else if (origlangLexConfig?.origLangId === languageId) {
      setStrongsNumbersInChapter([...new Set(core.getStrongsList(core.getWordObjects(verseObjects) || []))])
    }
  }, [origlangLexConfig])

  /**
   * read a file from the lexicon folder in the lexicon repo zip stored in IndexedDB (zip-store). Does not
   *    download the zip.
   * @param {string} filename - file name within origlangLexConfig.lexiconPath
   * @return {Promise<string|null>} file contents, or a falsy value if not found
   */
  async function unzipFileFromCachedLexicon(filename) {
    const filePath = `${origlangLexConfig.lexiconPath}/${filename}`
    const file = await lexiconProps?.actions?.fileFromZip(filePath)
    // console.log(`initLexicon.unzipFileFromCachedLexicon`, file)
    return file
  }

  /**
   * read the lexicon entry file for a strongs number from the stored lexicon repo zip
   * @param {string|number} strongs - lexicon entry id (e.g. 5 for G00050)
   * @return {Promise<string|null>} file contents, or a falsy value if not found
   */
  async function getGlossFromCachedLexicon(strongs) {
    const filename = `${strongs}.json`
    const file = await unzipFileFromCachedLexicon(filename)
    // console.log(`initLexicon.getGlossFromCachedLexicon`, !!file)
    return file
  }

  /**
   * check if the lexicon repo zip is stored in IndexedDB (zip-store) by trying to read the entry for strongs
   *    number 1
   * @return {Promise<boolean>} true if the zip is stored and has that entry
   */
  async function isLexiconRepoCached() {
    const file = await getGlossFromCachedLexicon(1)
    // console.log(`initLexicon.isLexiconRepoCached`, !!file)
    return !!file
  }

  /**
   * find best fit lexicon repo for given languageId and testament, and save its config in greekLexConfig or
   *    hebrewLexConfig. Searches the latest release of, in order: <owner>/<languageId>, unfoldingWord/<languageId>,
   *    test_org/<languageId>, <owner>/en, unfoldingWord/en (see findBestLexicon). Sets the testament's lexicon
   *    error if no lexicon is found. Only finds the repo: the zip is downloaded later by
   *    loadLexiconDataForRepo().
   * @param {boolean} isNT - true for the Greek lexicon, false for the Hebrew lexicon
   * @param {string} [owner] - DCS organization to search first; test_org when not given
   * @return {Promise<void>}
   */
  async function initLexiconForTestament(isNT, owner) {
    const LexOwner = owner || 'test_org'
    const setLexicon = isNT ? setGreekLexConfig : setHebrewLexConfig
    const lexConfig = await findBestLexicon(languageId, server, LexOwner, setLexicon, isNT)

    if (!lexConfig) {
      const OrigLang = getOriginalLanguageStr(isNT)
      setOrigLangError(`initLexicon() - failure to find ${OrigLang} Lexicon`, isNT)
    }
  }

  // find the lexicons again when the language, owner or server changes
  useEffect(() => {
    /**
     * find best fit lexicon repos for both testaments of given languageId, looking in owner first, current
     *    testament first. Waits before each search so other resources can load first.
     * @return {Promise<void>}
     */
    async function getLexicons() {
      if (languageId && server) {
        await delay(2000) // wait for other resources to load
        await initLexiconForTestament(isNT_, owner) // find lexicon for current testament
        await delay(1000) // wait for other resources to load
        await initLexiconForTestament(!isNT_, owner) // find lexicon for other testament
      }
    }

    getLexicons()
  }, [languageId, owner, server])

  /**
   * get the key for the current lexicon's glosses in IndexedDB (gloss-store). Only call it once
   *    origlangLexConfig is set.
   * @return {string} path in format `server/owner/languageId_repoResourceId/ref`
   */
  function getGlossesCachePath() {
    const lexiconCachePath = `${origlangLexConfig.server}/${origlangLexConfig.owner}/${lexRepoName}/${origlangLexConfig.ref}`
    return lexiconCachePath
  }

  // download the lexicon zip (if needed) each time useRepository gives a new lexicon repo. Also runs when a load
  // finishes, so a repo that arrived during an earlier load is still loaded.
  useEffect(() => {
    /**
     * make sure an up-to-date lexicon repo zip is in IndexedDB (zip-store), then load the glosses already in the
     *    gloss cache and set lexCacheInit. Sets the lexicon error if the zip could not be loaded.
     *    - outdated: a new release has a new tag, so it is stored under a new key. If the same tag was published
     *      again (its publish date differs from the one saved with the zip, or none was saved), the stored zip and
     *      the glosses extracted from it are removed so they are loaded again.
     *    - download: if the zip is not stored, it is downloaded with lexiconProps.actions.storeZip(), which gets
     *      `<server>/<owner>/<repo>/archive/<tag>.zip`, and the release's publish date is saved with it.
     *    - clean up: once loaded, zips and glosses of other versions of the repo are removed.
     *    Does nothing while a load is in progress, before the repo is read, if the repo is not the
     *    current lexicon repo, or if this repo was already loaded. If the lexicon changes during the load, its
     *    results are dropped.
     * @return {Promise<void>}
     */
    const loadLexiconDataForRepo = async () => {
      // console.log(`useLexicon.loadLexiconDataForRepo: hook called`, { fetchingLexicon, repository, storeZip: !!lexiconProps?.actions?.storeZip})

      if (!fetchingLexicon && repository && lexiconProps?.actions?.storeZip &&
        (loadedRepositoryRef.current !== repository) && isCurrentLexiconRepo(repository)) {
        loadedRepositoryRef.current = repository
        const loadLexKey = getGlossesCachePath()

        try {
          // console.log(`useLexicon.loadLexiconDataForRepo: fetching glosses`)
          setFetchingLexicon(true)
          const releasedAt = origlangLexConfig.releasedAt || null
          let lexiconRepoCached = await isLexiconRepoCached()
          const storedReleasedAt = releasedAt ? await fetchLexiconReleasedAt(loadLexKey) : null

          if (releasedAt && (storedReleasedAt !== releasedAt)) { // not stored yet, or the release was published again
            console.log(`useLexicon.loadLexiconDataForRepo: ${loadLexKey} released ${releasedAt}, stored from ${storedReleasedAt}, loading again`)
            await removeFromGlossesStore(loadLexKey) // glosses extracted from the old zip

            if (lexiconRepoCached) {
              await lexiconProps?.actions?.removeZip()
              lexiconRepoCached = false
            }
          }

          let lexiconWords = await fetchFromGlossesStore(loadLexKey)

          if (!lexiconWords) {
            lexiconWords = {}
          } else {
            // console.log(`useLexicon.loadLexiconDataForRepo: ${getGlossesCachePath()} cached lexicon words length`, Object.keys(lexiconWords).length)
          }

          if (lexiconRepoCached) {
            // console.log(`useLexicon.loadLexiconDataForRepo: lexicon zip already loaded`)
          } else {
            // console.log(`useLexicon.loadLexiconDataForRepo: loading from indexDB`)
            // the name here is confusing since it will download the repo zip file and store in index DB
            await lexiconProps?.actions?.storeZip()
            // verify that zip file is loaded
            lexiconRepoCached = await isLexiconRepoCached()

            if (lexiconRepoCached && releasedAt) {
              await saveLexiconReleasedAt(loadLexKey, releasedAt)
            }
          }

          if (lexKeyRef.current !== loadLexKey) {
            console.log(`useLexicon.loadLexiconDataForRepo: lexicon changed while loading, dropping ${loadLexKey}`)
          } else if (lexiconRepoCached) {
            await updateLexiconGlosses(lexiconWords)
            // console.log(`useLexicon.loadLexiconDataForRepo: lexicon loaded and ready`)
            setLexCacheInit(true)
            setOrigLangError(null)
            await removeOtherLexiconVersions(origlangLexConfig)
          } else {
            const originalLang = getOriginalLanguageStr(isNT_)
            console.warn(`useLexicon.loadLexiconDataForRepo: could not load ${originalLang} lexicon repo zip: ${getGlossesCachePath()}`)
            setOrigLangError(`Could not load ${originalLang} lexicon repo zip: ${getGlossesCachePath()}`)
          }
        } catch (e) {
          console.warn(`useLexicon.loadLexiconDataForRepo: exception thrown`, e)

          if (lexKeyRef.current === loadLexKey) { // otherwise the popup would say it is loading until the page is reloaded
            setOrigLangError(`Could not load lexicon ${loadLexKey}: ${e?.message || e}`)
          }
        }

        setFetchingLexicon(false)
      }
    }

    loadLexiconDataForRepo()
  }, [repository, fetchingLexicon])

  useEffect(() => {
    /**
     * once the lexicon is ready, load the glosses for the verse saved by fetchGlossesForVerse() (it may have
     *    been called before the lexicon was ready)
     * @return {Promise<void>}
     */
    const updateGlossesForLatestVerse = async () => {
      if (lexCacheInit) {
        // console.log(`useLexicon - init lexCacheInit now`, { lexCacheInit, strongsNumbersInVerse })

        if (strongsNumbersInVerse) { // get Lexicons for current verse
          // console.log(`useLexicon - init calling fetchGlossesForStrongsNumbers()`)
          await fetchGlossesForStrongsNumbers(strongsNumbersInVerse)
        }
      }
    }

    updateGlossesForLatestVerse()
  }, [lexCacheInit, strongsNumbersInVerse])

  // load the glosses for the chapter saved by fetchGlossesForChapter(). TRICKY: must come after the effect for the
  // verse, so that the verse's glosses are fetched first
  useEffect(() => {
    if (lexCacheInit && strongsNumbersInChapter) {
      fetchGlossesForStrongsNumbers(strongsNumbersInChapter)
    }
  }, [lexCacheInit, strongsNumbersInChapter])


  return {
    state: {
      repository,
      greekLexConfig,
      hebrewLexConfig,
      origlangLexConfig,
    },
    actions: {
      fetchGlossesForChapter,
      fetchGlossesForStrongsNumbers,
      fetchGlossesForVerse,
      getLexiconData,
      setGreekLexConfig,
      setHebrewLexConfig,
    },
  }
}
