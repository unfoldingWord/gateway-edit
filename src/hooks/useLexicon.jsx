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
  extractGlossesFromRepoZip,
  fetchFromGlossesStore,
  getOriginalLanguageStr,
  findBestLexicon,
  saveToGlossesStore,
} from '@utils/lexiconHelpers'

/**
 * Finds, downloads and caches the original-language lexicons (Greek for NT books, Hebrew for OT books)
 *    and provides glosses for Strong's numbers.
 *    - lexicon repos for both testaments are searched for when languageId or server changes
 *    - the lexicon repo zip is stored in IndexedDB by gitea-react-toolkit
 *    - extracted glosses are cached in IndexedDB (gloss-store), keyed by server/owner/repo/ref
 * @param {object} props
 * @param {string} props.bookId - current book id (e.g. 'tit'), used to select the NT or OT lexicon
 * @param {string} props.languageId - language of the lexicon to look for (falls back to en)
 * @param {string} props.server - DCS server URL
 * @return {{
 *   state: {
 *     repository: object|null,
 *     greekLexConfig: object|null,
 *     hebrewLexConfig: object|null,
 *     origlangLexConfig: object|null,
 *   },
 *   actions: {
 *     fetchGlossesForStrongsNumbers: function(string[]): Promise<void>,
 *     fetchGlossesForVerse: function(object[], string): Promise<void>,
 *     getLexiconData: function(string, string|number): object,
 *     setGreekLexConfig: function(object|null): void,
 *     setHebrewLexConfig: function(object|null): void,
 *   },
 * }}
 */
export default function useLexicon({
  bookId,
  languageId,
  server,
}) {
  const [greekError, setGreekError] = useState(null)
  const [hebrewError, setHebrewError] = useState(null)
  const [repository, setRepository] = useState(null)
  const [lexCacheInit, setLexCacheInit] = useState(false)
  const lexiconGlossesRef = useRef(null)
  const [fetchingLexicon, setFetchingLexicon] = useState(false)
  const [fetchingGlosses, setFetchingGlosses] = useState(false)
  const [greekLexConfig, setGreekLexConfig] = useState(null)
  const [hebrewLexConfig, setHebrewLexConfig] = useState(null)
  const [strongsNumbersInVerse, setStrongsNumbersInVerse] = useState(null)

  const isNT_ = isNT(bookId)

const origlangLexConfig = useMemo(() => getOriginalLanguageConfig(), [greekLexConfig, hebrewLexConfig, isNT_])

  const lexRepoName = origlangLexConfig ? `${origlangLexConfig.languageId}_${origlangLexConfig.resourceId}` : null
  const lexRepoFullName = origlangLexConfig ? `${origlangLexConfig.owner}/${lexRepoName}` : null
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

  useEffect(() => {
    // console.log(`useLexicon: bible ${bookId} changed testament ${isNT_}`)
    setRepository(null) // clear lexicon repo so it's reloaded after testament change
    setStrongsNumbersInVerse(null)
    lexiconGlossesRef.current = null
    setLexCacheInit(false)
  }, [isNT_])

  /**
   * callback for when useRepository has loaded the lexicon repo. Saves the repo only when it has a branch
   *    and its URL differs from the current repo, which triggers loading the lexicon data.
   * @param {object} repo - repo data from useRepository
   */
  function onRepository(repo) {
    if ( repo?.branch && (repo?.html_url !== repository?.html_url)) {
      // console.log(`useLexicon.onRepository(): url changed to ${repo?.html_url} from ${repository?.html_url}`, repo)
      setRepository(repo)
    }
  }

  /**
   * convert status/error message to gloss format so it can be shown in place of a gloss
   * @param {string} message
   * @return {{brief: string, long: string}}
   */
  function messageToGloss(message) {
    return {
      brief: message,
      long: message,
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
   * external function to get a gloss from the cached lexicon glosses. Does not fetch - if the gloss is not
   *    loaded yet, the gloss returned is a status or error message (see messageToGloss)
   * @param {string} lexiconId - lexicon to search (ugl or uhl)
   * @param {string|number} entryId - numerical part of the strongs number (e.g. '00005')
   * @return {object} gloss in format `{ [lexiconId]: { [entryId]: gloss } }`
   */
  const getLexiconData = useCallback((lexiconId, entryId) => {

      let gloss = null

    if (lexiconGlossesRef.current && entryId) {
      gloss = lexiconGlossesRef.current[entryId.toString()]

      if (!gloss) { // show reason we can't find gloss
        const defaultMessage = `### ERROR: Gloss not found`
        const message = getReasonForLexiconFailure(defaultMessage, entryId)
        gloss = messageToGloss(message)
      }
    } else { // show error or reason glosses are not loaded
      const defaultMessage = `Not ready - glosses not yet available`
      // console.log(`useLexicon.getLexiconData - lexiconId ${lexiconId}, lexiconGlossesRef.current.length = ${lexiconGlossesRef.current?.length}`)
      const message = getReasonForLexiconFailure(defaultMessage, entryId)
      gloss = messageToGloss(message)
    }
    return { [lexiconId]: { [entryId]: gloss } }
  }, [])

  /**
   * save updated lexicon glosses in lexiconGlossesRef and in IndexedDB (gloss-store)
   * @param {object} newLexiconGlosses - glosses keyed by strongs number
   * @return {Promise<void>}
   */
  async function updateLexiconGlosses(newLexiconGlosses) {
    // console.log(`useLexicon.updateLexiconGlosses -`, newLexiconGlosses)
    lexiconGlossesRef.current = newLexiconGlosses
    await saveToGlossesStore(getGlossesCachePath(), newLexiconGlosses)
  }

  /**
   * called to prefetch all the lexicon data for a verse. Does nothing if languageId is not the original
   *    language of the current lexicon. Saves the verse's strongs numbers, and fetches their glosses now
   *    if glosses are already loaded (otherwise they are fetched once the lexicon cache is initialized).
   * @param {object[]} verseObjects - verse objects of original language verse
   * @param {string} languageId - language of the verse (e.g. 'el-x-koine' or 'hbo')
   * @return {Promise<void>}
   */
  const fetchGlossesForVerse = useCallback(async (verseObjects, languageId) => {
    if (origlangLexConfig?.origLangId !== languageId) {
      return
    }

    if (origlangLexConfig && verseObjects?.length && !fetchingGlosses) {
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
  }, [origlangLexConfig, fetchingGlosses, strongsNumbersInVerse, lexiconGlossesRef, fetchGlossesForStrongsNumbers])

  /**
   * get the files from the cached lexicon repo zip
   * @return {Promise<object>} zipped files containing gloss data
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
   * used to preload glosses for a list of strongs numbers (useful to do as verse is loaded). Extracts any
   *    glosses not already cached from the lexicon repo zip, and saves them to IndexedDB if any were added.
   *    Does nothing if a fetch is already in progress or no lexicon config is loaded.
   * @param {string[]} strongs - strongs numbers to look up
   * @return {Promise<void>}
   */
  const fetchGlossesForStrongsNumbers = useCallback(async (strongs) => {
    if (strongs?.length && !fetchingGlosses && origlangLexConfig) {
      // console.log(`useLexicon.fetchGlossesForStrongsNumber: extracting strongs list length ${strongs.length}`, strongs)
      setFetchingGlosses(true)
      let newLexiconWords = (await fetchFromGlossesStore(getGlossesCachePath())) || {}
      // console.log(`useLexicon.fetchGlossesForStrongsNumber: already extracted word length ${Object.keys(newLexiconWords).length}`, newLexiconWords)
      const files = await getFilesFromCachedLexicon()
      let modified = await extractGlossesFromRepoZip(lexRepoName, origlangLexConfig, strongs, newLexiconWords, files)

      if (modified) {
        await updateLexiconGlosses(newLexiconWords)
        // console.log('useLexicon.fetchGlossesForStrongsNumbers: lexicon words updated, length', Object.keys(newLexiconWords).length)
      } else {
        lexiconGlossesRef.current = newLexiconWords
      }

      // console.log('useLexicon.fetchGlossesForStrongsNumbers: new word list length', strongs?.length)
      setFetchingGlosses(false)
    }
  }, [
    fetchingGlosses,
    origlangLexConfig,
    fetchFromGlossesStore,
    getGlossesCachePath,
    getFilesFromCachedLexicon,
    extractGlossesFromRepoZip,
    lexRepoName,
    updateLexiconGlosses,
    lexiconGlossesRef,
    setFetchingGlosses
  ])

  /**
   * read a file from the lexicon folder in the cached lexicon repo zip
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
   * read the lexicon entry file for a strongs number from the cached lexicon repo zip
   * @param {string|number} strongs - numerical part of the strongs number
   * @return {Promise<string|null>} file contents, or a falsy value if not found
   */
  async function getGlossFromCachedLexicon(strongs) {
    const filename = `${strongs}.json`
    const file = await unzipFileFromCachedLexicon(filename)
    // console.log(`initLexicon.getGlossFromCachedLexicon`, !!file)
    return file
  }

  /**
   * check if the lexicon repo zip is cached by trying to read the entry for strongs number 1
   * @return {Promise<boolean>}
   */
  async function isLexiconRepoCached() {
    const file = await getGlossFromCachedLexicon(1)
    // console.log(`initLexicon.isLexiconRepoCached`, !!file)
    return !!file
  }

  /**
   * find best fit lexicon repo for given languageId and testament, and save its config in greekLexConfig or
   *    hebrewLexConfig. Searches owner test_org on master, falling back to unfoldingWord and to en (see
   *    findBestLexicon). Sets the testament's lexicon error if no lexicon is found.
   * @param {boolean} isNT - true for the Greek lexicon, false for the Hebrew lexicon
   * @return {Promise<void>}
   */
  async function initLexiconForTestament(isNT) {
    const LexOwner = 'test_org'
    const branch = 'master'
    const setLexicon = isNT ? setGreekLexConfig : setHebrewLexConfig
    const lexConfig = await findBestLexicon(languageId, server, LexOwner, branch, setLexicon, isNT)

    if (!lexConfig) {
      const OrigLang = getOriginalLanguageStr(isNT)
      setOrigLangError(`initLexicon() - failure to find ${OrigLang} Lexicon`, isNT)
    }
  }

  useEffect(() => {
    /**
     * find best fit lexicon repos for both testaments of given languageId, current testament first.
     *    Waits before each search so other resources can load first.
     * @return {Promise<void>}
     */
    async function getLexicons() {
      if (languageId && server) {
        await delay(2000) // wait for other resources to load
        await initLexiconForTestament(isNT_) // find lexicon for current testament
        await delay(1000) // wait for other resources to load
        await initLexiconForTestament(!isNT_) // find lexicon for other testament
      }
    }

    getLexicons()
  }, [languageId, server])

  /**
   * get the key for the current lexicon's glosses in IndexedDB (gloss-store)
   * @return {string} path in format `server/owner/languageId_resourceId/ref`
   */
  function getGlossesCachePath() {
    const lexiconCachePath = `${origlangLexConfig.server}/${origlangLexConfig.owner}/${origlangLexConfig.languageId}_${origlangLexConfig.resourceId}/${origlangLexConfig.ref}`
    return lexiconCachePath
  }

  useEffect(() => {
    /**
     * make sure we have downloaded lexicon zip (downloading and storing it in IndexedDB if needed), then load
     *    cached glosses and set lexCacheInit. Sets the lexicon error if the zip could not be loaded.
     * @return {Promise<void>}
     */
    const loadLexiconDataForRepo = async () => {
      // console.log(`useLexicon.loadLexiconDataForRepo: hook called`, { fetchingLexicon, repository, storeZip: !!lexiconProps?.actions?.storeZip})

      if (!fetchingLexicon && repository && lexiconProps?.actions?.storeZip) {
        try {
          // console.log(`useLexicon.loadLexiconDataForRepo: fetching glosses`)
          setFetchingLexicon(true)
          let lexiconWords = await fetchFromGlossesStore(getGlossesCachePath())

          if (!lexiconWords) {
            lexiconWords = {}
          } else {
            // console.log(`useLexicon.loadLexiconDataForRepo: ${getGlossesCachePath()} cached lexicon words length`, Object.keys(lexiconWords).length)
          }

          let lexiconRepoCached = await isLexiconRepoCached()

          if (lexiconRepoCached) {
            // console.log(`useLexicon.loadLexiconDataForRepo: lexicon zip already loaded`)
          } else {
            // console.log(`useLexicon.loadLexiconDataForRepo: loading from indexDB`)
            // fetch repo zip file and store in index DB
            await lexiconProps?.actions?.storeZip()
            // verify that zip file is loaded
            lexiconRepoCached = await isLexiconRepoCached()
          }

          if (lexiconRepoCached) {
            await updateLexiconGlosses(lexiconWords)
            // console.log(`useLexicon.loadLexiconDataForRepo: lexicon loaded and ready`)
            setLexCacheInit(true)
            setOrigLangError(null)
          } else {
            const originalLang = getOriginalLanguageStr(isNT_)
            console.warn(`useLexicon.loadLexiconDataForRepo: could not load ${originalLang} lexicon repo zip: ${getGlossesCachePath()}`)
            setOrigLangError(`Could not load ${originalLang} lexicon repo zip: ${getGlossesCachePath()}`)
          }
        } catch (e) {
          console.warn(`useLexicon.loadLexiconDataForRepo: exception thrown`, e)
        }

        setFetchingLexicon(false)
      }
    }

    loadLexiconDataForRepo()
  }, [repository])

  useEffect(() => {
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


  return {
    state: {
      repository,
      greekLexConfig,
      hebrewLexConfig,
      origlangLexConfig,
    },
    actions: {
      fetchGlossesForStrongsNumbers,
      fetchGlossesForVerse,
      getLexiconData,
      setGreekLexConfig,
      setHebrewLexConfig,
    },
  }
}
