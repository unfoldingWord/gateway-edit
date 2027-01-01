/** @jest-environment jsdom */
import React, { useEffect } from 'react'
import { act, render, waitFor } from '@testing-library/react'
import { getFilesFromRepoZip } from 'gitea-react-toolkit'
import useLexicon from '../useLexicon.jsx'
import { extractGlossesFromRepoZip } from '../../utils/lexiconHelpers'

const mockStore = {}
const mockRepo = { full_name: 'org/en_ugl', html_url: 'https://dcs/org/en_ugl', branch: 'v1' }
const mockActions = { storeZip: jest.fn(), removeZip: jest.fn(), fileFromZip: async () => '{}' }

// t gives the English text
jest.mock('enhanced-word-aligner-rcl', () => ({
  Localization: {
    t: key => require('../../common/translation.json')[key], is_initialized: () => true, locale_init: () => {},
  },
}))
jest.mock('localforage', () => ({ createInstance: () => ({}) }))
jest.mock('gitea-react-toolkit', () => ({
  getFilesFromRepoZip: jest.fn(),
  useRepository: ({ full_name, repository, onRepository }) => {
    const { useEffect } = require('react')
    useEffect(() => {
      if (full_name && !repository) {
        onRepository(mockRepo)
      }
    })
    return { actions: mockActions }
  },
}))
jest.mock('scripture-resources-rcl', () => ({
  core: {
    getWordObjects: verseObjects => verseObjects,
    getStrongsList: words => words.map(({ strong }) => strong),
  },
}))
jest.mock('../../utils/resources', () => ({ delay: () => Promise.resolve() }))
jest.mock('../../utils/lexiconHelpers', () => ({
  ...jest.requireActual('../../utils/lexiconHelpers'),
  extractGlossesFromRepoZip: jest.fn(),
  fetchFromGlossesStore: async key => mockStore[key] && { ...mockStore[key] },
  fetchLexiconReleasedAt: async () => null,
  findBestLexicon: async (languageId, server, owner, setLexicon, isNT) => {
    const config = {
      server, owner, languageId, ref: 'v1', lexiconPath: 'content',
      repoResourceId: isNT ? 'ugl' : 'uhl', origLangId: isNT ? 'el-x-koine' : 'hbo',
    }
    setLexicon(config)
    return config
  },
  removeOtherLexiconVersions: async () => {},
  saveToGlossesStore: async (key, data) => {
    mockStore[key] = data
  },
}))

const words = (...strongs) => strongs.map(strong => ({ type: 'word', strong }))
const verse1 = words('G00010', 'G00020')
const chapter = words('G00010', 'G00020', 'G00030', 'G00030', 'G00990') // 99 is not in the lexicon
let lexicon

// asks for the glosses as WorkspaceContainer does
function Harness({ verse, chapterShown, onOpenArticle }) {
  lexicon = useLexicon({
    bookId: 'tit', languageId: 'en', server: 'https://dcs', owner: 'org', onOpenArticle,
  })
  const { state: { origlangLexConfig }, actions } = lexicon

  useEffect(() => {
    actions.fetchGlossesForVerse(verse, 'el-x-koine')
  }, [verse, origlangLexConfig])
  useEffect(() => {
    actions.fetchGlossesForChapter(chapterShown, 'el-x-koine')
  }, [chapterShown, origlangLexConfig])
  return null
}

const harness = (verse, chapterShown) => React.createElement(Harness, { verse, chapterShown })
const getPopup = entryId => lexicon.actions.getLexiconData('ugl', entryId).ugl[entryId].popup
const getLookedUp = () => extractGlossesFromRepoZip.mock.calls.map(([, , strongs]) => strongs)

beforeEach(() => {
  jest.clearAllMocks()
  Object.keys(mockStore).forEach(key => delete mockStore[key])
  getFilesFromRepoZip.mockResolvedValue({ 'en_ugl/content/1.json': {} })
  extractGlossesFromRepoZip.mockImplementation(async (repo, config, strongs, glosses) => {
    await new Promise(resolve => setTimeout(resolve, 20))
    strongs.filter(strong => strong !== 'G00990').forEach(strong => {
      const id = parseInt(strong.slice(1, -1))
      glosses[id] = { brief: `gloss ${id}`, long: `long ${id}` }
    })
    return true
  })
})

describe('useLexicon', () => {
  it('loads only the verse if the chapter is not shown', async () => {
    render(harness(verse1, null))
    await waitFor(() => expect(mockStore['https://dcs/org/en_ugl/v1'][2]).toBeTruthy())
    expect(getLookedUp()).toEqual([['G00010', 'G00020']])
    expect(getPopup(3).text).toEqual('Go to this word\'s verse to load its entry')
  })

  it('loads the verse first, and then the chapter in one fetch', async () => {
    render(harness(verse1, chapter))
    await waitFor(() => expect(getPopup(99).text).toEqual('No entry for this word'))
    expect(getLookedUp()).toEqual([['G00010', 'G00020'], ['G00010', 'G00020', 'G00030', 'G00990']])
    expect(lexicon.actions.getLexiconData('ugl', 3).ugl[3].brief).toEqual('gloss 3')
  })

  it('opens articles with the latest function it was given', async () => {
    const [first, latest] = [jest.fn(), jest.fn()]
    const withOpen = onOpenArticle => React.createElement(Harness, { verse: verse1, chapterShown: null, onOpenArticle })
    const { rerender } = render(withOpen(first))
    await waitFor(() => expect(getPopup(1).brief).toEqual('gloss 1'))
    const { onOpenArticle } = getPopup(1)
    rerender(withOpen(latest))
    onOpenArticle('articles/realia-6.6.md')
    expect(first).not.toHaveBeenCalled()
    expect(latest).toHaveBeenCalledWith('articles/realia-6.6.md')
    rerender(withOpen(undefined))
    expect(getPopup(1).onOpenArticle).toBeUndefined()
  })

  it('does not lose a verse asked for while the chapter loads, or unzip the lexicon again for known words', async () => {
    const { rerender } = render(harness(verse1, chapter))
    await waitFor(() => expect(getLookedUp()).toHaveLength(2)) // the chapter is loading
    rerender(harness(words('G00040'), chapter))
    await waitFor(() => expect(mockStore['https://dcs/org/en_ugl/v1'][4]).toBeTruthy())
    const fetchCount = getFilesFromRepoZip.mock.calls.length

    rerender(harness(words('G00030', 'G00990'), chapter))
    await act(() => new Promise(resolve => setTimeout(resolve, 60)))
    expect(getFilesFromRepoZip).toHaveBeenCalledTimes(fetchCount)
  })
})
