/** @jest-environment jsdom */
import fs from 'fs'
import path from 'path'
import { getResearchHtml } from '../researchHtml'
import { getClickedLink, getLinkType, getResearchTitle } from '../researchLinks'

const repo = { owner: 'unfoldingWord', repo: 'en_resources', languageId: 'en', ref: 'master' }

describe('getLinkType', () => {
  it.each([
    ['articles/fauna-2.24.md', 'page'],
    ['images/WEB-0055_barleyhead.jpg', 'image'],
    ['images/map.PNG', 'image'],
    ['routes/075-ruth.geojson', null],
    ['LICENSE', null],
  ])('%s: %s', (file, type) => {
    expect(getLinkType(file)).toBe(type)
  })
})

describe('getResearchTitle', () => {
  it.each([
    ['# Lion\n\ntext', 'Lion'],
    ['# David\'s Kingdom\\_7\n', 'David\'s Kingdom_7'],
    ['## Only a section', ''],
    [null, ''],
  ])('%j: %s', (markdown, title) => {
    expect(getResearchTitle(markdown)).toBe(title)
  })
})

describe('getClickedLink', () => {
  const markdown = fs.readFileSync(path.join(__dirname, 'fixtures/research/rut-2-7.md'), 'utf8')
  const element = document.createElement('div')
  element.innerHTML = getResearchHtml(`${markdown}\n\n[route](../../routes/075-ruth.geojson) plain`, repo, 'rut/2/7.md')
  const findLink = text => [...element.querySelectorAll('a')].find(link => link.textContent === text)

  it('opens a page', () => {
    expect(getClickedLink({ target: findLink('Sheaf') })).toEqual({
      path: 'articles/realia-1.1.7.md', type: 'page', caption: '',
    })
  })

  it('opens an image with its credit', () => {
    expect(getClickedLink({ target: element.querySelector('img') })).toEqual({
      path: 'images/WEB-0055_barleyhead.jpg',
      type: 'image',
      caption: 'A head of the barley plant. Credit: © T.Voekler, CC BY-SA 3.0, via Wikimedia Commons',
    })
  })

  it('leaves the rest to the browser', () => {
    expect(getClickedLink({ target: findLink('route') })).toBeNull()
    expect(getClickedLink({ target: findLink('CC BY-SA 4.0') })).toBeNull()
    expect(getClickedLink({ target: findLink('Sheaf'), metaKey: true })).toBeNull()
    expect(getClickedLink({ target: element.querySelector('h1') })).toBeNull()
  })

  it('does not trust a path in the data', () => {
    const unsafe = document.createElement('div')
    unsafe.innerHTML = getResearchHtml('<a href="https://example.com" data-research-path="x.md">x</a>', repo, 'rut/2/7.md')
    expect(getClickedLink({ target: unsafe.querySelector('a') })).toBeNull()
  })
})
