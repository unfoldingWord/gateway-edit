/** @jest-environment jsdom */
import React from 'react'
import { act, render } from '@testing-library/react'
import { loadResearch } from '../../utils/researchHelpers'
import useResearch from '../useResearch'

jest.mock('../../utils/researchHelpers', () => ({
  ...jest.requireActual('../../utils/researchHelpers'),
  loadResearch: jest.fn(),
}))

const spanish = { owner: 'org', repo: 'es_resources', languageId: 'es' }
const english = { owner: 'unfoldingWord', repo: 'en_resources', languageId: 'en' }
const verse7 = {
  owner: 'org', languageId: 'es', bookId: 'rut', chapter: '2', verse: '7', isChapterView: false,
}
let research, requests

function Harness(props) {
  research = useResearch(props)
  return null
}

const element = props => React.createElement(Harness, props)
const reply = (index, result) => act(async () => {
  await requests[index].resolve(result)
})

beforeEach(() => {
  requests = []
  loadResearch.mockReset()
  loadResearch.mockImplementation(params => new Promise((resolve, reject) => {
    requests.push({ params, resolve, reject })
  }))
  jest.spyOn(console, 'warn').mockImplementation(() => {})
})

describe('useResearch', () => {
  it('loads a verse, then the chapter summary', async () => {
    const { rerender } = render(element(verse7))
    expect(research.status).toBe('loading')
    expect(requests[0].params).toEqual({ owner: 'org', languageId: 'es', path: 'rut/2/7.md', useEnglish: false })
    await reply(0, { repo: spanish, markdown: '# 2:7', hasEnglish: false })
    expect(research).toMatchObject({ status: 'ready', markdown: '# 2:7', repo: spanish })

    rerender(element({ ...verse7, isChapterView: true }))
    expect(research).toMatchObject({ status: 'loading', markdown: null })
    expect(requests[1].params.path).toBe('rut/2/chapter.md')
  })

  it('ignores a late reply, for another verse or language', async () => {
    const { rerender } = render(element(verse7))
    rerender(element({ ...verse7, verse: '8' }))
    rerender(element({ ...verse7, verse: '8', languageId: 'fr' }))
    await reply(2, { repo: spanish, markdown: 'new', hasEnglish: false })
    await reply(0, { repo: spanish, markdown: 'old verse', hasEnglish: false })
    await reply(1, { repo: spanish, markdown: 'old language', hasEnglish: false })
    expect(research.markdown).toBe('new')
  })

  it('shows English when asked, until the verse changes', async () => {
    const { rerender } = render(element(verse7))
    await reply(0, { repo: spanish, markdown: null, hasEnglish: true })
    expect(research).toMatchObject({ status: 'missing', hasEnglish: true })

    act(() => research.showEnglish())
    expect(requests[1].params.useEnglish).toBe(true)
    await reply(1, { repo: english, markdown: '# Ruth 2:7', hasEnglish: false })
    expect(research).toMatchObject({ status: 'ready', repo: english })

    rerender(element({ ...verse7, verse: '8' }))
    expect(requests[2].params.useEnglish).toBe(false)
  })

  it('can retry after an error', async () => {
    render(element(verse7))
    await act(async () => {
      await requests[0].reject(new Error('offline'))
    })
    expect(research.status).toBe('error')

    act(() => research.retry())
    expect(research.status).toBe('loading')
    await reply(1, { repo: spanish, markdown: 'text', hasEnglish: false })
    expect(research.status).toBe('ready')
  })

  it('waits for the organization and language', () => {
    render(element({ ...verse7, owner: '' }))
    expect(loadResearch).not.toHaveBeenCalled()
    expect(research.status).toBe('loading')
  })
})
