/** @jest-environment jsdom */
import { TextDecoder, TextEncoder } from 'util'
import React from 'react'
import { act, render } from '@testing-library/react'
import useAccountLayout from '../useAccountLayout'
import { getUserKey, useUserLocalStorage } from '../useUserLocalStorage.jsx'

Object.assign(global, { TextDecoder, TextEncoder })

const server = 'https://dcs'
const REPO = '/repos/ann/gatewayedit-settings'
const box = (w, i = 'tn') => ({ lg: [{ i, x: 0, y: 0, w, h: 5 }] })
const DEFAULT_LAYOUT = {
  lg: [[0, 4, 5], [4, 4, 5], [8, 4, 5], [0, 6, 10], [6, 6, 10], [0, 3, 10], [3, 4.5, 10], [7.5, 4.5, 10]]
    .map(([x, w, h], i) => ({ i: `${i}`, x, y: 0, w, h })),
}
const MAT = { bookId: 'mat', chapter: '1', verse: '1' }
const JHN = { bookId: 'jhn', chapter: '3', verse: '16' }
let dcs, hook, layout, setLayout, setHidden, setReference, setOwner, owner, reference, readyLayouts

const encode = data => Buffer.from(JSON.stringify(data)).toString('base64')
const saved = () => dcs.file && JSON.parse(Buffer.from(dcs.file.content, 'base64').toString())
const savedWidth = () => saved()?.settings.resourceLayout.lg[0].w
const calls = method => dcs.calls.filter(call => call.method === method)

const setFile = (settings, extra) => {
  dcs.repo = { full_name: 'ann/gatewayedit-settings', private: true, description: '' }
  dcs.file = { sha: 'sha0', content: encode({ app: 'gatewayEdit', version: 1, settings, ...extra }) }
}

const setLocal = (key, value) => localStorage.setItem(getUserKey('ann', key), JSON.stringify(value))
const getLocal = key => JSON.parse(localStorage.getItem(getUserKey('ann', key)))

// a small Door43
async function fakeFetch(url, { method = 'GET', body, headers = {}, keepalive } = {}) {
  const path = url.replace(`${server}/api/v1`, '')
  const data = body && JSON.parse(body)

  dcs.calls.push({
    method, path, data, keepalive, auth: headers.Authorization,
  })

  const reply = (status, json) => ({ ok: status < 300, status, json: () => Promise.resolve(json) })

  if (dcs.delay) {
    await new Promise(resolve => setTimeout(resolve, dcs.delay))
  }

  if (dcs.status) {
    return dcs.status === 'offline' ? Promise.reject(new Error('offline')) : reply(dcs.status, {})
  }

  if (path === '/user/repos') {
    dcs.repo = { ...data, full_name: `ann/${data.name}` }
    return reply(201, dcs.repo)
  }

  if (path === REPO) {
    return dcs.repo ? reply(200, dcs.repo) : reply(404, {})
  }

  if (path === `${REPO}/contents/settings.json`) {
    if (method === 'GET') {
      return dcs.file ? reply(200, dcs.file) : reply(404, {})
    }

    if (data.sha !== dcs.file?.sha) {
      return reply(422, {})
    }
    dcs.file = { sha: `sha${++dcs.count}`, content: data.content }
    return reply(200, { content: { sha: dcs.file.sha } })
  }
  return reply(...(dcs.others[path] || [404, {}]))
}

function Harness({ username = 'ann', token = 'TOKEN' }) { // eslint-disable-line react/prop-types
  hook = useAccountLayout({ server, username, token })
  const layoutSetting = useUserLocalStorage(username, 'resourceLayout', null, hook.revision)
  const hiddenSetting = useUserLocalStorage(username, 'minimizedCardIds', [], hook.revision)
  layout = layoutSetting[0]
  setLayout = layoutSetting[1]
  setHidden = hiddenSetting[1]

  const ownerSetting = useUserLocalStorage(username, 'owner', '', hook.revision)
  const referenceSetting = useUserLocalStorage(username, 'bibleReference', MAT, hook.revision)
  owner = ownerSetting[0]
  setOwner = ownerSetting[1]
  reference = referenceSetting[0]
  setReference = referenceSetting[1]

  if (hook.isReady) {
    readyLayouts.push(layout)
  }
  return null
}

const flush = async (time = 0) => {
  for (let i = 0; i < 8; i++) {
    // eslint-disable-next-line no-await-in-loop, require-await
    await act(async () => {
      jest.advanceTimersByTime(i ? 0 : time)
    })
  }
}

const open = async props => {
  const view = render(React.createElement(Harness, props))
  await flush()
  return view
}

const drag = value => act(() => {
  window.dispatchEvent(new MouseEvent('mouseup'))
  setLayout(value)
})
const hide = () => act(() => {
  Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
})

beforeEach(() => {
  jest.useFakeTimers('modern')
  localStorage.clear()
  dcs = { calls: [], count: 0, others: {} }
  readyLayouts = []
  global.fetch = jest.fn(fakeFetch)
  jest.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  jest.useRealTimers()
})

describe('loading', () => {
  it('opens with the layout from the account, never with another one first', async () => {
    setFile({ resourceLayout: box(7) })
    await open()
    expect(hook.isReady).toBe(true)
    expect(readyLayouts.every(shown => shown?.lg[0].w === 7)).toBe(true)
    await flush(20000)
    expect(calls('PUT')).toHaveLength(0)
  })

  it.each([['offline'], [401], [403], [500]])('opens with the layout of this browser on %s', async status => {
    setLocal('resourceLayout', box(5))
    dcs.status = status
    await open()
    expect(hook.isReady).toBe(true)
    expect(layout).toEqual(box(5))
  })

  it('does not wait long, or change the cards later', async () => {
    setFile({ resourceLayout: box(7) })
    dcs.delay = 5000
    await open()
    await flush(2900)
    expect(hook.isReady).toBe(false)
    await flush(200)
    expect(hook.isReady).toBe(true)
    await flush(5000)
    await flush(5000)
    expect(layout).toBeNull()
    drag(box(9)) // this browser never had the user's layout, so it must not replace it
    await flush(20000)
    await flush(20000)
    expect(savedWidth()).toBe(7)
  })

  it.each([
    ['bad json', { content: Buffer.from('{').toString('base64') }, 'not_ours'],
    ['another app', { content: encode({ a: 1 }) }, 'not_ours'],
    ['a newer format', { content: encode({ app: 'gatewayEdit', version: 2 }) }, 'newer'],
  ])('leaves %s alone', async (_name, file, problem) => {
    setFile({})
    dcs.file = { sha: 'x', ...file }
    await open()
    expect(hook).toMatchObject({ isReady: true, problem })
    drag(box(9))
    await flush(20000)
    expect(calls('PUT')).toHaveLength(0)
  })

  it('leaves a repo alone that is for something else', async () => {
    dcs.repo = { full_name: 'ann/gatewayedit-settings', private: true, description: 'mine' }
    await open()
    drag(box(9))
    await flush(20000)
    expect(hook.problem).toBe('not_ours')
    expect(dcs.file).toBeUndefined()
  })
})

describe('saving', () => {
  it('creates a private repo at the first change, without personal details', async () => {
    await open()
    expect(dcs.repo).toBeUndefined()
    drag(box(6))
    await flush(1500)
    expect(calls('POST')[0].data).toMatchObject({ private: true, auto_init: false })
    const { data } = calls('POST')[1]
    const author = { name: 'ann', email: 'ann@noreply.door43.org' }
    expect(data).toMatchObject({ author, committer: author, message: 'Update settings' })
    expect(savedWidth()).toBe(6)
    expect(JSON.stringify([saved(), console.warn.mock.calls, dcs.calls.map(({ path }) => path)])).not.toContain('TOKEN')
  })

  it('saves once after several changes', async () => {
    setFile({ resourceLayout: box(7) })
    await open()
    drag(box(5))
    await flush(5000)
    drag(box(6))
    await flush(9000)
    expect(calls('PUT')).toHaveLength(0)
    await flush(1100)
    expect(calls('PUT')).toHaveLength(1)
    expect(savedWidth()).toBe(6)
  })

  it('ignores what the grid does by itself, and starting values', async () => {
    await open()
    await flush(2000)
    act(() => setLayout(DEFAULT_LAYOUT))
    await flush(20000)
    expect(calls('POST')).toHaveLength(0)
  })

  it('saves a reset', async () => {
    setFile({ resourceLayout: box(7) })
    await open()
    await flush(2000)
    act(() => setLayout(null))
    await flush(10000)
    expect(saved().settings.resourceLayout).toBeNull()
  })

  it('uploads the changed layout of a current user, but not the default one', async () => {
    setLocal('resourceLayout', DEFAULT_LAYOUT)
    const view = await open()
    await flush(20000)
    expect(dcs.repo).toBeUndefined()
    view.unmount()
    setLocal('resourceLayout', box(5))
    await open()
    await flush(1500)
    expect(savedWidth()).toBe(5)
  })

  it('sends changes in one request when the page closes', async () => {
    setFile({ resourceLayout: box(7) })
    await open()
    drag(box(5))
    await flush()
    const count = dcs.calls.length
    hide()
    expect(dcs.calls.slice(count)).toMatchObject([{ method: 'PUT', keepalive: true }])
  })

  it('saves at logout, and keeps users apart', async () => {
    setFile({ resourceLayout: box(7) })
    const view = await open()
    drag(box(5))
    view.rerender(React.createElement(Harness, { username: 'bob', token: 'BOB' }))
    await flush()
    await flush(20000)
    expect(savedWidth()).toBe(5)
    expect(dcs.calls.filter(({ path, auth }) => path.includes('/ann/') && auth !== 'token TOKEN')).toEqual([])
    expect(dcs.calls.filter(({ method, auth }) => method !== 'GET' && auth === 'token BOB')).toEqual([])
    expect(layout).toBeNull()
  })

  it('keeps unsent changes for the next login', async () => {
    setFile({ resourceLayout: box(7) })
    const view = await open()
    dcs.status = 'offline'
    drag(box(5))
    await flush(10000)
    expect(getLocal('accountLayoutState').pending).toBe(true)
    view.unmount()
    await flush()
    dcs.status = null
    await open()
    expect(layout).toEqual(box(5))
    await flush(10000)
    expect(savedWidth()).toBe(5)
    expect(getLocal('accountLayoutState').pending).toBe(false)
  })

  it('wins from a window that saved first', async () => {
    setFile({ resourceLayout: box(7) })
    await open()
    dcs.file = { ...dcs.file, sha: 'other' }
    drag(box(5))
    await flush(10000)
    expect(savedWidth()).toBe(5)
  })

  it('makes the repo again if it was deleted', async () => {
    setFile({ resourceLayout: box(7) })
    await open()
    dcs.repo = dcs.file = undefined // eslint-disable-line no-multi-assign
    drag(box(5))
    await flush(10000)
    expect(dcs.repo.private).toBe(true)
    expect(savedWidth()).toBe(5)
  })

  it.each([['at login', true], ['later', false]])('does not save in a repo that was made public %s', async (_name, isBefore) => {
    setFile({ resourceLayout: box(7) })
    dcs.repo.private = !isBefore
    await open()
    dcs.repo.private = false
    drag(box(5))
    await flush(20000)
    expect(calls('PUT')).toHaveLength(0)
    expect(hook.problem).toBe('public')
  })

  it('leaves out a card for a repo that is not public, and keeps it in this browser', async () => {
    const card = (cardNum, owner) => ({
      cardNum, owner, server, languageId: 'en', resourceId: 'ult', title: owner,
    })
    dcs.others = { '/repos/open/en_ult': [200, { private: false }] }
    setLocal('addedScriptureCards', { cards: [card(3, 'open'), card(4, 'secret')], nextCardNum: 5 })
    const view = await open()
    await flush(1500)
    expect(saved().settings.addedScriptureCards.cards.map(({ owner }) => owner)).toEqual(['open'])
    expect(dcs.calls.filter(({ path }) => path.endsWith('en_ult')).every(({ auth }) => !auth)).toBe(true)
    view.unmount()
    await open()
    expect(getLocal('addedScriptureCards').cards.map(({ owner }) => owner)).toEqual(['open', 'secret'])
  })

  it('saves hidden cards', async () => {
    await open()
    act(() => setHidden(['tn']))
    await flush(1500)
    expect(saved().settings.minimizedCardIds).toEqual(['tn'])
  })
})

describe('chapter view', () => {
  const KEY = 'scripturePaneChapterView_0'
  let isChapterView, setIsChapterView

  // the card opens after the settings are loaded, as in the app
  function Card() {
    [isChapterView, setIsChapterView] = useUserLocalStorage('ann', KEY, false)
    return null
  }

  function App() {
    const { isReady } = useAccountLayout({ server, username: 'ann', token: 'TOKEN' })
    return isReady ? React.createElement(Card) : null
  }

  it.each([[true], [false]])('is saved and restored in a browser that had the opposite (%s)', async value => {
    setFile({ cardSettings: { [KEY]: !value } })
    const view = render(React.createElement(App))
    await flush()
    expect(isChapterView).toBe(!value)
    act(() => setIsChapterView(value))
    await flush(10000)
    expect(saved().settings.cardSettings).toEqual({ [KEY]: value })
    view.unmount()
    localStorage.clear()
    setLocal(KEY, !value)
    render(React.createElement(App))
    await flush()
    expect(isChapterView).toBe(value)
  })
})

describe('organization, language and reference', () => {
  const MINUTES = 60 * 1000

  it('restores them', async () => {
    setFile({ owner: 'org', languageId: 'fr', bibleReference: JHN })
    await open()
    expect([owner, getLocal('languageId'), reference]).toEqual(['org', 'fr', JHN])
  })

  it('keeps those of this browser if the account has none', async () => {
    setLocal('owner', 'org')
    setLocal('bibleReference', JHN)
    setFile({ resourceLayout: box(7) })
    await open()
    expect([owner, getLocal('languageId'), reference, layout]).toEqual(['org', null, JHN, box(7)])
  })

  it('saves the organization soon, also when the user goes to a verse after that', async () => {
    setFile({ bibleReference: MAT })
    await open()
    act(() => setOwner('org'))
    act(() => setReference(JHN))
    await flush(10000)
    expect(saved().settings).toMatchObject({ owner: 'org', bibleReference: JHN })
  })

  it('saves the verse only after a while, or when the page closes', async () => {
    setFile({ bibleReference: MAT })
    await open()
    act(() => setReference(JHN))
    await flush(4 * MINUTES)
    expect(calls('PUT')).toHaveLength(0)
    await flush(MINUTES)
    expect(calls('PUT')).toHaveLength(1)
    expect(saved().settings.bibleReference).toEqual(JHN)
    act(() => setReference(MAT))
    await flush()
    hide()
    await flush()
    expect(calls('PUT')).toHaveLength(2)
    expect(saved().settings.bibleReference).toEqual(MAT)
  })

  it('checks again that the repo is private before a late save', async () => {
    setFile({ bibleReference: MAT })
    await open()
    act(() => setReference(JHN))
    await flush()
    dcs.repo.private = false
    await flush(5 * MINUTES)
    expect(calls('PUT')).toHaveLength(0)
    expect(hook.problem).toBe('public')
  })

  it.each([['another browser saved since', 'other', 7, MAT], ['nobody else saved', 'sha0', 5, JHN]])(
    'handles an unsent verse when %s', async (_name, sha, width, place) => {
      setFile({ resourceLayout: box(7), bibleReference: MAT })
      dcs.file.sha = sha
      setLocal('resourceLayout', box(5))
      setLocal('bibleReference', JHN)
      setLocal('accountLayoutState', { server, sha: 'sha0', pending: true, isOnlyReference: true })
      await open()
      expect(layout.lg[0].w).toBe(width)
      expect(reference).toEqual(place)
    })
})

describe('scripture of a card', () => {
  const KEY = 'scripturePaneConfig_0'
  const TARGET_KEY = 'scripturePaneTarget_0'
  const target = { server, owner: 'org', languageId: 'en' }
  const scripture = owner => ({
    server, owner, languageId: 'en', resourceId: 'ust', title: `${owner}/en_ust`, resourceLink: `${owner}/en/ust/master`, userAdded: true,
  })

  it.each([['open', true], ['secret', false], ['broken', false]])('is saved if its repo is public: %s', async (owner, isSaved) => {
    dcs.others = { '/repos/open/en_ust': [200, { private: false }], '/repos/broken/en_ust': [500, {}] }
    setFile({ owner: 'org', languageId: 'en' })
    const view = await open()
    setLocal(KEY, scripture(owner))
    setLocal(TARGET_KEY, target)
    setLocal('scriptureVersionHistory', [scripture(owner)])
    act(() => setHidden(['tn']))
    await flush(10000)
    expect(saved().settings.minimizedCardIds).toEqual(['tn'])
    expect(JSON.stringify(saved()).includes(owner)).toBe(isSaved)
    view.unmount()
    await open()
    expect(getLocal(KEY)).toEqual(scripture(owner)) // also if it is only in this browser
    expect(getLocal('scriptureVersionHistory')).toEqual([scripture(owner)])
  })

  it('replaces the one of another organization', async () => {
    setFile({ owner: 'org', languageId: 'en', cardSettings: { [KEY]: scripture('open') } })
    setLocal(KEY, scripture('old'))
    setLocal(TARGET_KEY, { ...target, owner: 'old' })
    await open()
    expect([getLocal(KEY), getLocal(TARGET_KEY)]).toEqual([scripture('open'), target])
  })
})
