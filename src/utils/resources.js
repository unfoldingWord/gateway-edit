import { getResourceLink } from 'single-scripture-rcl'
import { core } from 'scripture-resources-rcl'
import {
  HTTP_GET_MAX_WAIT_TIME,
  LOADING_RESOURCE,
  MANIFEST_INVALID_ERROR,
  MANIFEST_NOT_FOUND_ERROR,
} from '@common/constants'
import {
  INITIALIZED_STATE,
  INVALID_MANIFEST_ERROR,
  LOADING_STATE,
  MANIFEST_NOT_LOADED_ERROR,
} from 'translation-helps-rcl'
import { doFetch } from '@utils/network'

export async function getResource({
  bookId,
  chapter,
  verse,
  resourceId,
  owner,
  languageId,
  ref,
  server,
}) {
  // resourceLink will be in format: ${scripture.owner}/${scripture.languageId}/${scripture.resourceId}/${ref}
  const resourceLink = getResourceLink({
    owner,
    languageId,
    resourceId,
    ref,
  })

  let resource

  try {
    resource = await core.resourceFromResourceLink({
      resourceLink,
      reference: {
        projectId: bookId,
        chapter: chapter,
        verse: verse,
      },
      config: {
        server,
        cache: { maxAge: 1 * 60 * 60 * 1000 }, // 1 hr
        timeout: HTTP_GET_MAX_WAIT_TIME,
        skipNetworkCheck: true,
      },
    })
  } catch (e) {
    console.log(`getResource(${resourceLink}) failed, exception: `, e)
  }

  resource = resource || {}
  resource.resourceLink = getRepoUrl(owner, languageId, resourceId, server)
  return resource
}

export async function getResourceManifest(resourceRef) {
  const resource = await getResource(resourceRef)

  if (!resource?.manifest) {
    console.log(`getResourceManifest(${ getResourceLink(resourceRef) }) failed`)
    return null
  }

  return resource?.manifest
}

export async function getResourceBibles(resourceRef) {
  let bibles = null
  let httpCode = null
  const resource = await getResource(resourceRef)

  if (resource?.manifest?.projects) {
    bibles = resource.manifest.projects.map((item) => (item.identifier))
  } else {
    console.log(`getResourceBibles() response`, resource?.manifestHttpResponse)
    httpCode = resource?.manifestHttpResponse?.status
  }

  const resourceLink = resource?.resourceLink
  return {
    bibles,
    httpCode,
    resourceLink,
  }
}

/**
 * make url for repo
 * @param owner
 * @param languageId
 * @param resourceId
 * @param server
 * @return {string}
 */
export function getRepoUrl(owner, languageId, resourceId, server) {
  const repoUrl = `${owner}/${languageId}_${resourceId}`
  return `${server || ''}/${repoUrl}`
}

/**
 * Appends path to resource repo to error message
 * @param errorStr - base error message
 * @param owner
 * @param languageId
 * @param resourceId
 * @param server
 * @param {string} ref - optional ref (branch or tag)
 * @return {string} error string with resource path
 */
export function getErrorMessageForResourceLink(errorStr, owner, languageId, resourceId, server, ref = null) {
  let repoUrl = getRepoUrl(owner, languageId, resourceId, server)

  if (ref) {
    repoUrl += `&ref=${ref}`
  }

  const errorMsg = errorStr + repoUrl
  return errorMsg
}


/**
 * decode resource status into string.  Currently only English
 * @param resourceStatus - object that contains state and errors that are detected
 * @param owner
 * @param languageId
 * @param resourceId
 * @param server - contains the server being used
 * @param {string} ref - optional ref (branch or tag)
 * @return empty string if no error, else returns user error message
 */
export function getResourceMessage(resourceStatus, owner, languageId, resourceId, server, ref = null) {
  let message = ''

  if (resourceStatus[LOADING_STATE]) {
    message = LOADING_RESOURCE
  } else if (resourceStatus[INITIALIZED_STATE]) {
    if (resourceStatus[MANIFEST_NOT_LOADED_ERROR]) {
      message = MANIFEST_NOT_FOUND_ERROR
    } else if (resourceStatus[INVALID_MANIFEST_ERROR]) {
      message = MANIFEST_INVALID_ERROR
    }

    if (message) {
      message = getErrorMessageForResourceLink(message, owner, languageId, resourceId, server, ref)
      console.log(`getResourceMessage() - Resource Error: ${message}`, resourceStatus)
    }
  }
  return message
}

/**
 * find the latest version for published bible
 * @param {string} server
 * @param {string} org
 * @param {string} lang
 * @param {string} bible
 * @param {function} processError
 * @return {Promise<*>}
 */
export async function getLatestBibleRepo(server, org, lang, bible, processError) {
  const url = `${server}/api/v1/catalog/search/?owner=${org}&repo=${lang}_${bible}&metadataType=rc`
  const results = await doFetch(url, {}, HTTP_GET_MAX_WAIT_TIME)
    .then(response => {
      if (response?.status !== 200) {
        const errorCode = response?.status
        console.warn(`WorkSpace - error getting latest original lang from ${url}, ${errorCode}`)
        processError(null, errorCode)
        return null
      }
      return response?.data
    })
  const foundItem = results?.data?.[0]
  let repo = foundItem?.url

  if (foundItem?.metadata_api_contents_url) {
    // "metadata_api_contents_url": "https://qa.door43.org/api/v1/repos/unfoldingWord/el-x-koine_ugnt/contents/manifest.yaml?ref=v0.9"
    let parts = foundItem?.metadata_api_contents_url.split('?')
    let pathParts = parts[0].split('/')
    pathParts = pathParts.slice(0, -1)
    repo = pathParts.join('/') + '?' + parts[1]
  }
  return repo
}

/**
 * Parses a repository name in the format "languageId/resourceId" into its components.
 * @param {string} repoName - The repository name to parse (e.g., "en/ult")
 * @return {{languageId: string, resourceId: string}} An object containing the languageId and resourceId
 */
export function parseRepoName(repoName) {
  const [languageId, resourceId] = repoName.trim().split('/')
  return {languageId, resourceId}
}

/**
 * Creates a promise that resolves after a specified delay
 * @param {number} ms - The delay in milliseconds
 * @return {Promise<void>} A promise that resolves after the specified delay
 */
export function delay(ms) {
  return new Promise((resolve) =>
    setTimeout(resolve, ms),
  )
}

/**
 * Detects and retrieves the Electron version from the user agent string.
 * Checks if the application is running in a browser environment and searches
 * for the Electron version in the user agent string.
 *
 * @return {string|null} The Electron version string if detected, null otherwise
 */
export function getElectronVersion() {
  let electronVersion = null;
  if (typeof window !== 'undefined') {
    const userAgent = window?.navigator?.userAgent?.toLowerCase()

    if (userAgent?.includes('electron')) {
      electronVersion = userAgent.match(/electron\/(\S+)/)?.[1]
      // console.log(`isRunningInElectron() - detected Electron user agent: ${electronVersion}`)
    }
  }

  return electronVersion;
}

/**
 * Detects if the application is running within an Electron/Electronite environment.
 * Checks multiple indicators including user agent, window process properties,
 * and Node.js process versions to determine if Electron is present.
 *
 * @return {boolean} true if running in Electron, false otherwise
 */
export function isRunningInElectronOrElectronite() {
  if (typeof window !== 'undefined') {
    const electronVersion = getElectronVersion();
    if (electronVersion) {
      return true;
    }

    const win = window
    if (win?.process?.type === 'renderer') {
      console.log('isRunningInElectronOrElectronite() - detected win Electron renderer process type')
      return true
    }

    if (win?.process?.versions?.electron) {
      console.log('isRunningInElectronOrElectronite() - detected win Electron process version:', win.process.versions?.electron)
      return true
    }
  }

  if (
    typeof process !== 'undefined' &&
    process.versions?.electron
  ) {
    console.log('isRunningInElectronOrElectronite() - detected Electron process version:', process.versions?.electron)
    return true
  }

  return false
}

/**
 * Retrieves the Electronite version from the window environment.
 * Checks if the application is running in Electron/Electronite and attempts
 * to access the ELECTRONITE_VERSION from window.env.
 *
 * @return {string|null} The Electronite version string if available, null otherwise
 */
export function getElectroniteVersion() {
  let electroniteVersion = null;
  if (isRunningInElectronOrElectronite()) {
    if (window.env) {
      electroniteVersion = window.env.ELECTRONITE_VERSION;
      // console.log(`getElectroniteVersion() - Electronite Version:`, electroniteVersion);
    } else {
      console.log('getElectroniteVersion() - Window environment not available');
    }
  }
  return electroniteVersion
}

/**
 * Retrieves the Gateway application version from the window environment.
 * Checks if the application is running in Electron/Electronite and attempts
 * to access the APP_VERSION from window.env.
 *
 * @return {string|null} The Gateway app version string if available, null otherwise
 */
export function getGatewayAppVersion() {
  let gatewayAppVersion = null;
  if (isRunningInElectronOrElectronite()) {
    if (window.env) {
      gatewayAppVersion = window.env.APP_VERSION;
      // console.log(`getGatewayAppVersion() - Gateway App Version:`, gatewayAppVersion);
    } else {
      console.log('getGatewayAppVersion() - Window environment not available');
    }
  }
  return gatewayAppVersion
}
