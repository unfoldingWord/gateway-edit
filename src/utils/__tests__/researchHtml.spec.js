/** @jest-environment jsdom */
import fs from 'fs'
import path from 'path'
import { getResearchHtml } from '../researchHtml'

const repo = { owner: 'unfoldingWord', repo: 'en_resources', languageId: 'en', ref: 'master' }
const RAW = 'https://git.door43.org/api/v1/repos/unfoldingWord/en_resources/raw'
const PAGE = 'https://git.door43.org/unfoldingWord/en_resources/src/branch/master'
const readFixture = name => fs.readFileSync(path.join(__dirname, 'fixtures/research', name), 'utf8')

function render(markdown, filePath = 'rut/2/7.md') {
  const element = document.createElement('div')
  element.innerHTML = getResearchHtml(markdown, repo, filePath)
  return element
}

describe('getResearchHtml', () => {
  it('shows a verse', () => {
    const verse = render(readFixture('rut-2-7.md'))
    expect(verse.querySelector('h1').textContent).toBe('Ruth 2:7')

    const images = [...verse.querySelectorAll('img')]

    expect(images.map(image => image.getAttribute('src'))).toEqual([
      `${RAW}/images/WEB-0055_barleyhead.jpg?ref=master`,
      `${RAW}/images/WEB-0837_sheaves_of_barley.jpg?ref=master`,
    ])
    expect(images.every(image => image.getAttribute('loading') === 'lazy')).toBe(true)

    const article = [...verse.querySelectorAll('a')].find(link => link.textContent === 'Sheaf')
    expect(article.getAttribute('href')).toBe(`${PAGE}/articles/realia-1.1.7.md`)
    expect(article.getAttribute('target')).toBe('_blank')
    expect(article.getAttribute('rel')).toBe('noopener noreferrer')

    const hebrew = verse.querySelector('span[lang=he]')
    expect(hebrew.getAttribute('dir')).toBe('rtl')
    expect(hebrew.textContent).toBe('ואספתי בעמרים')
    // the credits must stay
    expect(verse.textContent).toContain('© T.Voekler, CC BY-SA 3.0')
    expect(verse.textContent).toContain('Research data © United Bible Societies')
  })

  it('shows a chapter summary, with links to its verses', () => {
    const chapter = render(readFixture('rut-2-chapter.md'), 'rut/2/chapter.md')
    const hrefs = [...chapter.querySelectorAll('a')].map(link => link.getAttribute('href'))
    expect(hrefs).toContain(`${PAGE}/rut/2/7.md`)
    expect(hrefs.every(href => href.startsWith('https://'))).toBe(true)
  })

  it('removes unsafe HTML', () => {
    const unsafe = render([
      '# Title', '', '<script>window.hacked = true</script>', '', '<img src="x.jpg" onerror="alert(1)">', '',
      '[bad](javascript:alert(1))', '', '<a href="JaVaScript:alert(1)" onclick="alert(1)">worse</a>', '',
      '<iframe src="https://example.com"></iframe><form><input></form><style>body{display:none}</style>', '',
      '<p id="root" class="fixed" style="position:fixed">text</p>',
    ].join('\n'))
    expect(unsafe.innerHTML).not.toMatch(/script|onerror|onclick|iframe|<form|<input|<style|style=|id=|class=/i)
    expect(unsafe.textContent).toContain('text')
  })
})
