/** @jest-environment jsdom */
import React from 'react'
import { act, render } from '@testing-library/react'
import { fetchResearchFile } from '../../utils/researchHelpers'
import useResearchFile from '../useResearchFile'
import useResearchLinks from '../useResearchLinks'

jest.mock('../../utils/researchHelpers', () => ({
  ...jest.requireActual('../../utils/researchHelpers'),
  fetchResearchFile: jest.fn(),
}))

const repo = { owner: 'unfoldingWord', repo: 'en_resources', ref: 'master' }
const lion = { repo, path: 'articles/fauna-2.24.md', type: 'page' }
const sheaf = { repo, path: 'articles/realia-1.1.7.md', type: 'page' }
let links, file

function LinksHarness() {
  links = useResearchLinks()
  return null
}

function FileHarness({ path }) { // eslint-disable-line react/prop-types
  file = useResearchFile(repo, path)
  return null
}

describe('useResearchLinks', () => {
  it('replaces the content, and goes back', () => {
    render(React.createElement(LinksHarness))
    expect(links.link).toBeNull()

    act(() => links.openLink(lion))
    expect(links).toMatchObject({ link: lion, canGoBack: false })

    act(() => links.openLink(sheaf))
    expect(links).toMatchObject({ link: sheaf, canGoBack: true })

    act(() => links.goBack())
    expect(links).toMatchObject({ link: lion, canGoBack: false })
  })

  it('does not repeat the link that is shown', () => {
    render(React.createElement(LinksHarness))
    act(() => links.openLink(lion))
    act(() => links.openLink({ ...lion }))
    expect(links.canGoBack).toBe(false)
  })

  it('forgets its history and returns the focus when closed', () => {
    const button = document.body.appendChild(document.createElement('button'))
    button.focus()
    render(React.createElement(LinksHarness))
    act(() => links.openLink(lion))
    act(() => links.openLink(sheaf))
    button.blur()
    act(() => links.close())
    expect(links).toMatchObject({ link: null, canGoBack: false })
    expect(document.activeElement).toBe(button)
  })
})

describe('useResearchFile', () => {
  let requests

  beforeEach(() => {
    requests = []
    fetchResearchFile.mockReset()
    fetchResearchFile.mockImplementation(() => new Promise((resolve, reject) => {
      requests.push({ resolve, reject })
    }))
    jest.spyOn(console, 'warn').mockImplementation(() => {})
  })

  it('ignores a late reply for the previous page', async () => {
    const { rerender } = render(React.createElement(FileHarness, { path: lion.path }))
    rerender(React.createElement(FileHarness, { path: sheaf.path }))
    await act(async () => {
      await requests[1].resolve('# Sheaf')
      await requests[0].resolve('# Lion')
    })
    expect(file).toMatchObject({ status: 'ready', markdown: '# Sheaf' })
  })

  it('has missing pages, and errors that can be retried', async () => {
    render(React.createElement(FileHarness, { path: lion.path }))
    await act(async () => {
      await requests[0].reject(new Error('offline'))
    })
    expect(file.status).toBe('error')
    act(() => file.retry())
    await act(async () => {
      await requests[1].resolve(null)
    })
    expect(file.status).toBe('missing')
  })

  it('loads nothing without a path', () => {
    render(React.createElement(FileHarness, { path: null }))
    expect(fetchResearchFile).not.toHaveBeenCalled()
  })
})
