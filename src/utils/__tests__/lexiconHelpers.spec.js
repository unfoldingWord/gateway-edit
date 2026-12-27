/// <reference types="jest" />
import '@testing-library/jest-dom'
//import { render, screen } from '@testing-library/react'

import { core } from 'scripture-resources-rcl'
import { addBriefToLongGloss, getLexiconData, getOriginalLanguageStr } from '../lexiconHelpers'

// the published package is ES modules, which jest does not transform in node_modules
jest.mock('enhanced-word-aligner-rcl', () => ({
  Localization: { t: key => key, is_initialized: () => true, locale_init: () => {} },
}))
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
    return getLexiconData('en', {}, 'https://git.door43.org', 'unfoldingWord', 'master', isNT)
  }

  beforeEach(() => core.getResourceManifest.mockReset())

  it.each(['uhl', 'uhal'])('should accept %s as the Hebrew project identifier, using the uhl repo', async (identifier) => {
    const config = await getLexicon(false, {
      identifier, format: 'json', path: `./${identifier}/v0/content`,
    })

    expect(config).toMatchObject({ resourceId: 'uhl', lexiconPath: `${identifier}/v0/content` })
    expect(core.getResourceManifest).toHaveBeenCalledTimes(1)
    expect(core.getResourceManifest).toHaveBeenCalledWith(expect.objectContaining({ resourceId: 'uhl' }))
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
