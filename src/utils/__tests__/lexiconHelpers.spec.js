/// <reference types="jest" />
import '@testing-library/jest-dom'
//import { render, screen } from '@testing-library/react'

import { get, removeRepoZip } from 'gitea-react-toolkit'
import { core } from 'scripture-resources-rcl'
import {
  addBriefToLongGloss,
  fetchFromGlossesStore,
  fetchLexiconReleasedAt,
  getLexiconData,
  getMissingEntryIds,
  getOriginalLanguageStr,
  removeOtherLexiconVersions,
  saveLexiconReleasedAt,
  saveToGlossesStore,
} from '../lexiconHelpers'

// the published package is ES modules, which jest does not transform in node_modules
jest.mock('enhanced-word-aligner-rcl', () => ({
  Localization: { t: key => key, is_initialized: () => true, locale_init: () => {} },
}))
jest.mock('localforage', () => ({
  createInstance: () => {
    const store = new Map()
    return {
      getItem: key => Promise.resolve(store.has(key) ? store.get(key) : null),
      setItem: (key, value) => Promise.resolve(store.set(key, value)),
      removeItem: key => Promise.resolve(store.delete(key)),
      keys: () => Promise.resolve([...store.keys()]),
    }
  },
}))
jest.mock('gitea-react-toolkit', () => ({ get: jest.fn(), removeRepoZip: jest.fn() }))
jest.mock('scripture-resources-rcl', () => ({
  core: {
    getLexiconResourceID: isNT => isNT ? 'ugl' : 'uhl',
    getResourceManifest: jest.fn(),
  },
}))

const GREEK = 'Greek'
const HEBREW = 'Hebrew'

describe('persistence.getOriginalLanguageStr', () => {
  it('isNT true should return Greek',() => {
    // when
    const isNT = true
    const expected = GREEK

    // then
    const results = getOriginalLanguageStr(isNT)

    expect(results).toEqual(expected)
  })

  it('isNT false should return Hebrew',() => {
    // when
    const isNT = false
    const expected = HEBREW

    // then
    const results = getOriginalLanguageStr(isNT)

    expect(results).toEqual(expected)
  })

  it('isNT falsy should return Hebrew',() => {
    // when
    const isNT = null
    const expected = HEBREW

    // then
    const results = getOriginalLanguageStr(isNT)

    expect(results).toEqual(expected)
  })
})

describe('lexiconHelpers.addBriefToLongGloss', () => {
  it('should put brief and a line break before long without changing the original', () => {
    const gloss = { brief: 'God', long: '(a) the one supreme being', lemma: 'θεός' }

    const results = addBriefToLongGloss(gloss)

    expect(results).toEqual({ ...gloss, long: 'God<br/><br/>(a) the one supreme being' })
    expect(gloss.long).toEqual('(a) the one supreme being')
  })

  it('should not repeat the text when brief and long are the same', () => {
    const gloss = { brief: 'Not ready', long: 'Not ready' }

    expect(addBriefToLongGloss(gloss)).toEqual(gloss)
  })

  it.each([
    [{ long: 'long only' }],
    [{ brief: 'brief only' }],
    [{ brief: '', long: 'long only' }],
    [null],
    [undefined],
  ])('should return %j unchanged', (gloss) => {
    expect(addBriefToLongGloss(gloss)).toEqual(gloss)
  })
})

describe('lexiconHelpers.getLexiconData', () => {
  const getLexicon = (isNT, project) => {
    core.getResourceManifest.mockResolvedValue({ manifest: { projects: [project] } })
    return getLexiconData('en', {}, 'https://git.door43.org', 'unfoldingWord', isNT)
  }

  const release = { tag_name: 'v0.3.1', published_at: '2026-12-28T19:36:48Z' }

  beforeEach(() => {
    core.getResourceManifest.mockReset()
    get.mockReset()
    get.mockResolvedValue(release)
  })

  it('should read the manifest from the latest release and return its tag and date', async () => {
    const config = await getLexicon(false, { identifier: 'uhal', format: 'json', path: './content' })

    expect(get).toHaveBeenCalledWith(expect.objectContaining({
      url: 'https://git.door43.org/api/v1/repos/unfoldingWord/en_uhal/releases/latest',
    }))
    expect(core.getResourceManifest).toHaveBeenCalledWith(expect.objectContaining({ ref: 'v0.3.1' }))
    expect(config).toMatchObject({ ref: 'v0.3.1', releasedAt: '2026-12-28T19:36:48Z' })
  })

  it('should skip repos that have no release', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    get.mockRejectedValue(new Error('404'))

    const config = await getLexicon(false, { identifier: 'uhal', format: 'json', path: './content' })
    warn.mockRestore()

    expect(config).toBeNull()
    expect(get).toHaveBeenCalledTimes(2) // uhal and uhl
    expect(core.getResourceManifest).not.toHaveBeenCalled()
  })

  it.each(['uhl', 'uhal'])('should accept %s as the Hebrew project identifier, trying the uhal repo first', async (identifier) => {
    const config = await getLexicon(false, {
      identifier, format: 'json', path: `./${identifier}/v0/content`,
    })

    expect(config).toMatchObject({ resourceId: 'uhl', repoResourceId: 'uhal', lexiconPath: `${identifier}/v0/content` })
    expect(core.getResourceManifest).toHaveBeenCalledTimes(1)
    expect(core.getResourceManifest).toHaveBeenCalledWith(expect.objectContaining({ resourceId: 'uhal' }))
  })

  it.each([
    ['is missing', () => Promise.resolve(null)],
    ['fails to load', () => Promise.reject(new Error('404'))],
    ['is not json', () => Promise.resolve({ manifest: { projects: [{ identifier: 'uhal', path: './content' }] } })],
  ])('should fall back to the uhl repo when the uhal repo %s', async (_, getUhal) => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    const project = { identifier: 'uhl', format: 'json', path: './content' }

    core.getResourceManifest.mockImplementation(({ resourceId }) => (
      resourceId === 'uhal' ? getUhal() : Promise.resolve({ manifest: { projects: [project] } })
    ))

    const config = await getLexiconData('en', {}, 'https://git.door43.org', 'unfoldingWord', false)
    warn.mockRestore()

    expect(config).toMatchObject({ resourceId: 'uhl', repoResourceId: 'uhl', lexiconPath: 'content' })
    expect(core.getResourceManifest.mock.calls.map(([args]) => args.resourceId)).toEqual(['uhal', 'uhl'])
  })

  it('should only try the ugl repo for Greek', async () => {
    const config = await getLexicon(true, { identifier: 'ugl', format: 'json', path: './content' })

    expect(config).toMatchObject({ resourceId: 'ugl', repoResourceId: 'ugl' })
    expect(core.getResourceManifest.mock.calls.map(([args]) => args.resourceId)).toEqual(['ugl'])
  })

  it.each([
    ['uhal for Greek', true, 'uhal', 'json'],
    ['an unknown Hebrew identifier', false, 'uhb', 'json'],
    ['uhal that is not json', false, 'uhal', 'text/markdown'],
  ])('should reject %s', async (_, isNT, identifier, format) => {
    const config = await getLexicon(isNT, { identifier, format, path: './content' })

    expect(config).toBeNull()
  })
})

describe('lexiconHelpers.removeOtherLexiconVersions', () => {
  it('should remove only the zips and glosses of other versions of the same repo', async () => {
    const server = 'https://git.door43.org'
    const path = `${server}/unfoldingWord/en_uhal`
    const otherRepo = `${server}/unfoldingWord/en_ugl/v0.5`

    for (const key of [`${path}/master`, `${path}/v0.3`, `${path}/v0.3.1`, otherRepo]) {
      // eslint-disable-next-line no-await-in-loop
      await saveToGlossesStore(key, { 1: {} })
      // eslint-disable-next-line no-await-in-loop
      await saveLexiconReleasedAt(key, 'date')
    }

    await removeOtherLexiconVersions({
      server, owner: 'unfoldingWord', languageId: 'en', repoResourceId: 'uhal', ref: 'v0.3.1',
    })

    expect(removeRepoZip.mock.calls.map(([args]) => args)).toEqual(['master', 'v0.3'].map(branch => ({
      server, owner: 'unfoldingWord', repo: 'en_uhal', branch,
    })))
    expect(await fetchFromGlossesStore(`${path}/master`)).toBeNull()
    expect(await fetchLexiconReleasedAt(`${path}/v0.3`)).toBeNull()
    expect(await fetchFromGlossesStore(`${path}/v0.3.1`)).toEqual({ 1: {} })
    expect(await fetchLexiconReleasedAt(`${path}/v0.3.1`)).toEqual('date')
    expect(await fetchFromGlossesStore(otherRepo)).toEqual({ 1: {} })
  })
})

describe('getMissingEntryIds', () => {
  it('gets the entries that were not found, for each part of a Hebrew word', () => {
    expect(getMissingEntryIds(['b:H7225', 'H1254a', 'H9999', 'c:H9999'], { 7225: {}, 1254: {} })).toEqual(['9999'])
  })

  it('leaves out the last digit of a Greek number', () => {
    expect(getMissingEntryIds(['G39720', 'G14010'], { 3972: {} })).toEqual(['1401'])
  })

  it('is empty without strongs numbers', () => {
    expect(getMissingEntryIds(undefined, {})).toEqual([])
  })
})
