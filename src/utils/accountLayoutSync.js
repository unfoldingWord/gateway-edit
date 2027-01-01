/**
 * Keeps the settings (card layout, organization, language and Bible reference) in this browser and in the user's Door43
 * account the same (plans/save-layout-to-account.md)
 */
import isEqual from 'deep-equal'
import { getLocalStorageItem, getUserKey, setLocalStorageValue } from '@hooks/useUserLocalStorage.jsx' // jest needs the extension
import {
  addLocalCards,
  filterSettings,
  getBrowserCardSettings,
  getCardRepoUrl,
  getReplacedCards,
  getScripturesToCheck,
  isCardSettingKey,
  isCustomized,
  ACCOUNT_KEYS,
  REFERENCE_KEY,
} from '@utils/accountLayout'
import {
  ensurePrivateRepo,
  isOutdatedError,
  isPublicRepo,
  readAccountSettings,
  writeAccountSettings,
} from '@utils/accountSettings'
import { getCardStorageKeys } from '@utils/addedScriptureCards'

export const LOAD_TIMEOUT = 3000 // in milliseconds; then the cards open with the layout of this browser
export const SAVE_DELAY = 10000 // after the last change; each save is a commit
export const REFERENCE_SAVE_DELAY = 5 * 60 * 1000 // if the user only went to another verse
export const FIRST_SAVE_DELAY = 1500 // the first save takes longer, so there might not be time for it when closing

/**
 * `{ server, sha, pending, isOnlyReference, localCardNums, localKeys, localLinks }`: what this browser last loaded or
 * saved, if it has changes to save, if those are only to the Bible reference, and what is only in this browser
 */
const STATE_KEY = 'accountLayoutState'

/**
 * @param {object} params
 * @param {string} params.server
 * @param {string} params.username
 * @param {function} params.getToken - () => login token
 * @param {function} params.onReady - called once, when the cards can open
 * @param {function} params.onProblem - (problem) => called if the layout can't be saved in the account, see PROBLEMS
 */
export function createAccountLayoutSync({
  server, username, getToken, onReady, onProblem,
}) {
  let account = null // what readAccountSettings() found; null until that is known
  let canSave = false
  let loading = null
  let preparing = null
  let saving = null
  let isReady = false
  let isStopped = false
  let saveTimer = null
  let changeCount = 0
  let hasNewChanges = false // since the current save began
  let isRepoChecked = false // that it is private, since the last save
  const publicRepos = new Map() // by url, whether the repos of the scriptures are public

  const getAccount = () => ({ server, username, token: getToken() })

  const getState = () => {
    const state = getLocalStorageItem(getUserKey(username, STATE_KEY))
    return state?.server === server ? state : { server }
  }

  const setState = changes => setLocalStorageValue(getUserKey(username, STATE_KEY), { ...getState(), ...changes })

  function readSettings() {
    const read = keys => keys.reduce((settings, key) => (
      { ...settings, [key]: getLocalStorageItem(getUserKey(username, key)) }
    ), {})
    const prefix = getUserKey(username, '')
    const userKeys = Object.keys(localStorage).filter(key => key.startsWith(prefix)).map(key => key.slice(prefix.length))
    return { ...read(ACCOUNT_KEYS), cardSettings: read(userKeys.filter(isCardSettingKey)) }
  }

  const areReposChecked = () => {
    const { cards, others } = getScripturesToCheck(readSettings())
    return [...cards, ...others].every(scripture => publicRepos.has(getCardRepoUrl(scripture)))
  }

  const filterForAccount = () => filterSettings(readSettings(), card => publicRepos.get(getCardRepoUrl(card)) === true)

  function reportProblem(problem) {
    canSave = false

    if (!isStopped) {
      onProblem(problem)
    }
  }

  function finishLoading() {
    if (!isReady && !isStopped) {
      isReady = true
      onReady()
    }
  }

  /** replaces the layout of this browser */
  function applySettings(accountSettings, sha) {
    const browserSettings = readSettings()
    const state = getState()
    const settings = addLocalCards(filterSettings(accountSettings).settings, browserSettings, state.localCardNums)

    getReplacedCards(settings, browserSettings).flatMap(getCardStorageKeys)
      .forEach(key => localStorage.removeItem(getUserKey(username, key)))

    const newSettings = { ...settings, ...getBrowserCardSettings(settings, browserSettings, state, server) }

    Object.keys(newSettings).filter(key => key !== 'cardSettings')
      .forEach(key => setLocalStorageValue(getUserKey(username, key), newSettings[key]))
    setState({ sha, pending: false })
  }

  /** reads the account, and decides which layout to use. Rejects if the account can't be read. */
  async function load() {
    const found = await readAccountSettings(getAccount())

    if (isStopped) {
      return
    }

    const { sha: knownSha, pending, isOnlyReference } = getState()
    // an unsent verse must not undo what was changed in another browser since
    const keepsBrowserSettings = pending && knownSha && !(isOnlyReference && found.sha !== knownSha)
    account = found
    canSave = !found.problem

    if (found.problem) {
      reportProblem(found.problem)
    } else if (found.settings && !keepsBrowserSettings) {
      if (!isReady) {
        applySettings(found.settings, found.sha)
      } else if (!knownSha) {
        // the cards opened before this was known. This browser never had the user's layout, so it must not replace it.
        canSave = false
        setState({ pending: false })
      }
    } else if (pending || (!found.settings && !knownSha && isCustomized(filterSettings(readSettings()).settings))) {
      setState({ pending: true, isOnlyReference: !!pending && !!isOnlyReference })
      scheduleSave()
    }
  }

  function ensureLoaded() {
    if (!account && !loading) {
      loading = load().finally(() => {
        loading = null
      })
    }
    return loading
  }

  /** does the checks that are needed before a save */
  function prepare() {
    preparing = preparing || runChecks().finally(() => {
      preparing = null
    })
    return preparing
  }

  /** finds out which scriptures may be saved. Rejects if that isn't known for an added card. */
  async function checkRepos() {
    const { cards, others } = getScripturesToCheck(readSettings())
    const cardUrls = cards.map(getCardRepoUrl)
    const urls = [...new Set([...cardUrls, ...others.map(getCardRepoUrl)])].filter(url => !publicRepos.has(url))

    await Promise.all(urls.map(async url => {
      try {
        publicRepos.set(url, await isPublicRepo(url))
      } catch (error) {
        if (cardUrls.includes(url)) {
          throw error
        }
        publicRepos.set(url, false) // such as an old scripture on a server that is gone, which must not stop the save
      }
    }))
  }

  /** @return {Promise<boolean>} true if the layout can be saved */
  async function runChecks() {
    await ensureLoaded()

    if (!canSave) {
      return false
    }

    await checkRepos()

    if (!isRepoChecked) {
      const problem = await ensurePrivateRepo(getAccount())

      if (problem) {
        reportProblem(problem)
        return false
      }
      account.hasRepo = true
      isRepoChecked = true
    }
    return true
  }

  /** sends the layout, if it differs from what is in the account. prepare() must be done. */
  async function write(isClosing) {
    const savedCount = changeCount
    const { settings, ...local } = filterForAccount()

    if (!account.settings || !isEqual(settings, filterSettings(account.settings).settings)) {
      isRepoChecked = false // check again before the next save

      try {
        account.sha = await writeAccountSettings(getAccount(), settings, account.sha, isClosing)
      } catch (error) {
        if (!isOutdatedError(error)) {
          throw error
        }

        const latest = await readAccountSettings(getAccount()) // another window saved first; the last change wins

        if (latest.problem) {
          reportProblem(latest.problem)
          return
        }
        account.sha = await writeAccountSettings(getAccount(), settings, latest.sha)
      }
      account.settings = settings
    }
    setState({ sha: account.sha, ...local, pending: changeCount !== savedCount })
  }

  /** saves now, if there are changes */
  function save(isClosing = false) {
    clearTimeout(saveTimer)

    if (!getState().pending) {
      return Promise.resolve()
    }

    if (!saving) {
      // TRICKY: when the page is closing, only a request that is sent right away will finish
      const sent = canSave && isRepoChecked && areReposChecked() ?
        write(isClosing) :
        prepare().then(isPrepared => isPrepared && write(isClosing))

      saving = sent.catch(error => {
        // it is tried again after the next change, when back online, or at the next login
        console.warn(`accountLayoutSync - could not save the layout: ${error?.message}`)
      }).finally(() => {
        saving = null

        if (canSave && hasNewChanges) {
          scheduleSave()
        }
        hasNewChanges = false
      })
    }
    return saving
  }

  function scheduleSave() {
    clearTimeout(saveTimer)

    if (!isStopped) {
      const delay = getState().isOnlyReference ? REFERENCE_SAVE_DELAY : SAVE_DELAY

      saveTimer = setTimeout(() => {
        if (!saving) {
          isRepoChecked = false // it may have been a while
        }
        save()
      }, account?.hasRepo ? delay : FIRST_SAVE_DELAY)
    }
  }

  return {
    async start() {
      const timer = setTimeout(finishLoading, LOAD_TIMEOUT)

      try {
        await ensureLoaded()
      } catch (error) {
        console.warn(`accountLayoutSync - could not read the layout: ${error?.message}`)
      }
      clearTimeout(timer)
      finishLoading()
    },

    /**
     * call this when the user has changed a setting
     * @param {string} key
     */
    onChange(key) {
      if (isStopped || (account && !canSave)) {
        return
      }
      changeCount++
      hasNewChanges = !!saving

      const { pending, isOnlyReference } = getState()
      const hadOnlyReference = !pending || !!isOnlyReference
      setState({ pending: true, isOnlyReference: key === REFERENCE_KEY && hadOnlyReference })
      scheduleSave()

      if (!saving && account?.hasRepo) {
        prepare().catch(() => {}) // do the checks now, so that the layout can be sent right away if the page closes
      }
    },

    save,

    /** saves what is left, such as when the user logs out */
    stop() {
      const saved = isReady ? save() : Promise.resolve()
      isStopped = true
      clearTimeout(saveTimer)
      return saved
    },
  }
}
