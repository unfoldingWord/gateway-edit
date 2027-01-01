/**
 * Reads and writes the file with the user's settings, in a private repo of their Door43 account
 * (plans/save-layout-to-account.md).
 *
 * PRIVACY: nothing is written unless the repo is private. Commits have the username and a no-reply address. Don't use the
 * repo functions of gitea-react-toolkit here: with those, commits also have the user's real email address. Errors have
 * only the http status, not what was sent.
 */
export const SETTINGS_REPO = 'gatewayedit-settings'
export const SETTINGS_FILE = 'settings.json'
const DESCRIPTION = 'Settings of gatewayEdit, such as the card layout, saved by the app. Deleting this repo only resets them.'
const APP = 'gatewayEdit'
const FORMAT_VERSION = 1
const COMMIT_MESSAGE = 'Update settings'
const REQUEST_TIMEOUT = 15000 // in milliseconds
const MAX_KEEPALIVE_LENGTH = 60000 // browsers allow 64 KB
const NOT_FOUND = 404
const OUTDATED = [NOT_FOUND, 409, 422] // the file was deleted, changed or created since it was read

/** why the settings can't be saved in the account */
export const PROBLEMS = {
  PUBLIC: 'public', // the user made the repo public
  NOT_OURS: 'not_ours', // there is something else in the repo
  NEWER: 'newer', // the file is from a newer version of the app
}

class HttpError extends Error {
  constructor(status) {
    super(`HTTP ${status}`)
    this.status = status
  }
}

/** fetches json. Rejects on any error except 404, which gives null */
async function request({ server, token }, path, { method = 'GET', body, keepalive = false } = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT)

  try {
    const response = await fetch(`${server}/api/v1/${path}`, {
      method,
      cache: 'no-store',
      headers: { 'Authorization': `token ${token}`, ...(body && { 'Content-Type': 'application/json' }) },
      signal: controller.signal,
      ...(body && { body: JSON.stringify(body) }),
      ...(keepalive && { keepalive }),
    })

    if (response.status === NOT_FOUND && method === 'GET') {
      return null
    }

    if (!response.ok) {
      throw new HttpError(response.status)
    }
    return await response.json()
  } finally {
    clearTimeout(timer)
  }
}

const getRepoPath = ({ username }) => `repos/${encodeURIComponent(username)}/${SETTINGS_REPO}`
const getFilePath = account => `${getRepoPath(account)}/contents/${SETTINGS_FILE}`

function encode(text) {
  return btoa(Array.from(new TextEncoder().encode(text), byte => String.fromCharCode(byte)).join(''))
}

function decode(base64) {
  return new TextDecoder().decode(Uint8Array.from(atob(base64.replace(/\s/g, '')), char => char.charCodeAt(0)))
}

/** the problem with a repo, or null if it can be used */
function getRepoProblem({ username }, repo) {
  const isSame = repo.full_name?.toLowerCase() === `${username}/${SETTINGS_REPO}`.toLowerCase() // not if it was renamed

  if (!isSame) {
    return PROBLEMS.NOT_OURS
  }
  return repo.private === true ? null : PROBLEMS.PUBLIC
}

function parseFile(content) {
  try {
    const { app, version, settings } = JSON.parse(decode(content))

    if (app !== APP || !Number.isInteger(version)) {
      return { problem: PROBLEMS.NOT_OURS }
    }
    return version > FORMAT_VERSION ? { problem: PROBLEMS.NEWER } : { settings }
  } catch {
    return { problem: PROBLEMS.NOT_OURS }
  }
}

/**
 * @typedef {{ server: string, username: string, token: string }} Account
 */

/**
 * reads the saved settings. Rejects if that isn't known, such as when offline.
 * @param {Account} account
 * @return {Promise<{hasRepo: boolean, settings: object|null, sha: string|null, problem: string|null}>} settings is null
 *    if nothing was saved. They come from a file that the user can edit, so they need to be checked.
 */
export async function readAccountSettings(account) {
  const result = { hasRepo: false, settings: null, sha: null, problem: null }
  const repo = await request(account, getRepoPath(account))

  if (!repo) {
    return result
  }

  const problem = getRepoProblem(account, repo)

  if (problem) {
    return { ...result, hasRepo: true, problem }
  }

  const file = await request(account, getFilePath(account))

  if (!file) { // saving failed after the repo was created, or the repo is for something else
    return { ...result, hasRepo: true, problem: repo.description === DESCRIPTION ? null : PROBLEMS.NOT_OURS }
  }
  return { ...result, hasRepo: true, sha: file.sha, ...parseFile(file.content || '') }
}

/**
 * makes sure that there is a private repo to save in
 * @param {Account} account
 * @return {Promise<string|null>} the problem with it, or null
 */
export async function ensurePrivateRepo(account) {
  const repo = await request(account, getRepoPath(account)) || await request(account, 'user/repos', {
    method: 'POST',
    // TRICKY: no auto_init, since that makes a commit with the user's real email address
    body: { name: SETTINGS_REPO, description: DESCRIPTION, private: true, auto_init: false },
  })
  return getRepoProblem(account, repo)
}

/**
 * saves the settings. Call ensurePrivateRepo() before each save.
 * @param {Account} account
 * @param {object} settings - from filterSettings
 * @param {string|null} sha - of the file that this replaces; null if there is none
 * @param {boolean} [isClosing] - the page may be closing, so let the request finish after that
 * @return {Promise<string>} sha of the new file
 */
export async function writeAccountSettings(account, settings, sha, isClosing = false) {
  const author = { name: account.username, email: `${account.username}@noreply.door43.org` }
  const text = JSON.stringify({
    app: APP, version: FORMAT_VERSION, savedAt: new Date().toISOString(), settings,
  }, null, 2)
  const content = encode(text)
  const result = await request(account, getFilePath(account), {
    method: sha ? 'PUT' : 'POST',
    body: {
      message: COMMIT_MESSAGE, author, committer: author, content, ...(sha && { sha }),
    },
    keepalive: isClosing && content.length < MAX_KEEPALIVE_LENGTH,
  })
  return result.content.sha
}

/** true if a save failed because the file is not the one that was read, such as when another window saved first */
export const isOutdatedError = error => OUTDATED.includes(error?.status)

/**
 * checks if anyone can see a repo. No login is sent.
 * @param {string} url - api address of the repo
 * @return {Promise<boolean>} rejects if that isn't known
 */
export async function isPublicRepo(url) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT)

  try {
    const response = await fetch(url, { credentials: 'omit', signal: controller.signal })

    if (response.ok) {
      return (await response.json()).private === false
    }

    if ([401, 403, NOT_FOUND].includes(response.status)) {
      return false
    }
    throw new HttpError(response.status)
  } finally {
    clearTimeout(timer)
  }
}
