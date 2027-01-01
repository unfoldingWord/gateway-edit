import {
  clearResearchCache,
  findResearchRepo,
  getResearchRepoCandidates,
} from '../researchRepo'
import {
  getPageUrl,
  getRawUrl,
  getResearchPath,
  loadResearch,
  resolveAddress,
} from '../researchHelpers'

const API = 'https://git.door43.org/api/v1/repos'
const ENGLISH = `${API}/unfoldingWord/en_resources`
const SPANISH = `${API}/unfoldingWord/es-419_resources`
const ORG = `${API}/es-419_gl/es-419_resources`
const PATH = 'rut/2/7.md'
const raw = (repoUrl, ref = 'master') => `${repoUrl}/raw/${PATH}?ref=${ref}`
const repoReply = (ref = 'master') => ({ json: { default_branch: ref } })

let replies // by url: { json }, { text }, { status } or an Error. Others are not found.

beforeEach(() => {
  clearResearchCache()
  replies = {}
  global.fetch = jest.fn(url => {
    const reply = replies[url] || { status: 404 }

    if (reply instanceof Error) {
      return Promise.reject(reply)
    }

    const { status = 200, json, text } = reply

    return Promise.resolve({
      ok: status === 200, status, json: () => Promise.resolve(json), text: () => Promise.resolve(text),
    })
  })
})

const requested = () => global.fetch.mock.calls.map(([url]) => url)

describe('getResearchRepoCandidates', () => {
  const names = (...args) => getResearchRepoCandidates(...args).map(({ owner, repo }) => `${owner}/${repo}`)

  it('has the organization, then unfoldingWord, then English', () => {
    expect(names('es-419_gl', 'es-419')).toEqual([
      'es-419_gl/es-419_resources', 'unfoldingWord/es-419_resources', 'unfoldingWord/en_resources',
    ])
  })

  it('leaves out duplicates', () => {
    expect(names('unfoldingWord', 'en')).toEqual(['unfoldingWord/en_resources'])
    expect(names('unfoldingword', 'fr')).toEqual(['unfoldingword/fr_resources', 'unfoldingWord/en_resources'])
    expect(names('other', 'en')).toEqual(['other/en_resources', 'unfoldingWord/en_resources'])
  })

  it('has only the default without an organization', () => {
    expect(names()).toEqual(['unfoldingWord/en_resources'])
  })
})

describe('findResearchRepo', () => {
  it('uses the organization repo first, and its default branch', async () => {
    replies = { [ORG]: repoReply('main'), [SPANISH]: repoReply(), [ENGLISH]: repoReply() }
    expect(await findResearchRepo('es-419_gl', 'es-419')).toEqual({
      owner: 'es-419_gl', repo: 'es-419_resources', languageId: 'es-419', ref: 'main',
    })
    expect(requested()).toEqual([ORG])
  })

  it('uses unfoldingWord second', async () => {
    replies = { [SPANISH]: repoReply(), [ENGLISH]: repoReply() }
    expect(await findResearchRepo('es-419_gl', 'es-419')).toMatchObject({ owner: 'unfoldingWord', languageId: 'es-419' })
    expect(requested()).toEqual([ORG, SPANISH])
  })

  it('uses English last', async () => {
    replies = { [ENGLISH]: repoReply() }
    expect(await findResearchRepo('es-419_gl', 'es-419')).toMatchObject({ owner: 'unfoldingWord', languageId: 'en' })
    expect(requested()).toEqual([ORG, SPANISH, ENGLISH])
  })

  it('remembers the repos it found, but not those it did not', async () => {
    replies = { [SPANISH]: repoReply() }
    await findResearchRepo('es-419_gl', 'es-419')
    await findResearchRepo('es-419_gl', 'es-419')
    expect(requested()).toEqual([ORG, SPANISH, ORG])
  })

  it('finds a repo that is published while the app is open', async () => {
    replies = { [ENGLISH]: repoReply() }
    expect(await findResearchRepo('test_org', 'es-419')).toMatchObject({ languageId: 'en' })
    replies[SPANISH] = repoReply()
    expect(await findResearchRepo('test_org', 'es-419')).toMatchObject({ owner: 'unfoldingWord', languageId: 'es-419' })
  })

  it.each([
    ['a network error', new Error('offline')],
    ['a server error', { status: 500 }],
  ])('does not fall back on %s, and tries again next time', async (name, reply) => {
    replies = { [ORG]: reply, [ENGLISH]: repoReply() }
    await expect(findResearchRepo('es-419_gl', 'es-419')).rejects.toThrow()
    expect(requested()).toEqual([ORG])

    replies = { [ORG]: repoReply() }
    expect(await findResearchRepo('es-419_gl', 'es-419')).toMatchObject({ owner: 'es-419_gl' })
  })

  it('rejects if there are no repos at all', async () => {
    await expect(findResearchRepo('es-419_gl', 'es-419')).rejects.toThrow('No research repo')
  })
})

describe('getResearchPath', () => {
  it.each([
    [{ bookId: 'rut', chapter: '2', verse: '7' }, false, 'rut/2/7.md'],
    [{ bookId: 'RUT', chapter: 2, verse: 7 }, true, 'rut/2/chapter.md'],
    [{ bookId: 'psa', chapter: '060', verse: '01' }, false, 'psa/60/1.md'],
    [{ bookId: 'psa', chapter: '60', verse: 'front' }, false, 'psa/60/front.md'],
    [{ bookId: 'rut', chapter: '2', verse: '7-9' }, false, 'rut/2/7.md'],
    [{ bookId: 'rut', chapter: 'front', verse: 'intro' }, false, null],
    [{ bookId: 'rut', chapter: '2', verse: 'intro' }, false, null],
    [{ bookId: '', chapter: '2', verse: '7' }, false, null],
  ])('%j, chapter view %s: %s', (reference, isChapterView, path) => {
    expect(getResearchPath(reference, isChapterView)).toBe(path)
  })
})

describe('addresses', () => {
  const repo = { owner: 'unfoldingWord', repo: 'en_resources', ref: 'master' }

  it('makes file and page addresses', () => {
    expect(getRawUrl(repo, 'images/a b.jpg')).toBe(`${ENGLISH}/raw/images/a%20b.jpg?ref=master`)
    expect(getPageUrl(repo, PATH)).toBe('https://git.door43.org/unfoldingWord/en_resources/src/branch/master/rut/2/7.md')
  })

  it.each([
    ['../../articles/flora-3.1.1.md', PATH, { path: 'articles/flora-3.1.1.md' }],
    ['6.md', 'rut/2/chapter.md', { path: 'rut/2/6.md' }],
    ['../rut/2/7.md', 'articles/fauna-2.24.md', { path: PATH }],
    ['../../../../secret.md', PATH, { path: 'secret.md' }],
    ['https://www.openstreetmap.org/?mlat=31.6#map=10/31.6/34.5', PATH,
      { url: 'https://www.openstreetmap.org/?mlat=31.6#map=10/31.6/34.5' }],
    ['javascript:alert(1)', PATH, null],
    ['data:text/html,x', PATH, null],
    ['http://', PATH, null],
  ])('resolves %s in %s', (address, filePath, target) => {
    expect(resolveAddress(address, filePath)).toEqual(target)
  })
})

describe('loadResearch', () => {
  const spanishUser = { owner: 'es-419_gl', languageId: 'es-419', path: PATH }

  it('loads from the translated repo', async () => {
    replies = { [ORG]: repoReply('main'), [raw(ORG, 'main')]: { text: '# Rut' } }
    expect(await loadResearch(spanishUser)).toMatchObject({ markdown: '# Rut', hasEnglish: false, repo: { owner: 'es-419_gl' } })
  })

  it('offers English if only that repo has the file', async () => {
    replies = { [ORG]: repoReply(), [ENGLISH]: repoReply(), [raw(ENGLISH)]: { text: '# Ruth' } }
    expect(await loadResearch(spanishUser)).toMatchObject({ markdown: null, hasEnglish: true, repo: { owner: 'es-419_gl' } })
    expect(await loadResearch({ ...spanishUser, useEnglish: true }))
      .toMatchObject({ markdown: '# Ruth', repo: { owner: 'unfoldingWord', languageId: 'en' } })
  })

  it('does not offer English if neither repo has the file', async () => {
    replies = { [ORG]: repoReply(), [ENGLISH]: repoReply() }
    expect(await loadResearch(spanishUser)).toMatchObject({ markdown: null, hasEnglish: false })
  })

  it('does not offer English if it is already using it', async () => {
    replies = { [ENGLISH]: repoReply() }
    expect(await loadResearch(spanishUser)).toMatchObject({ markdown: null, hasEnglish: false, repo: { languageId: 'en' } })
  })

  it('has no file to request without a path', async () => {
    replies = { [ORG]: repoReply() }
    expect(await loadResearch({ ...spanishUser, path: null })).toMatchObject({ markdown: null, hasEnglish: false })
    expect(requested()).toEqual([ORG])
  })

  it('rejects on a server error for the file', async () => {
    replies = { [ORG]: repoReply(), [raw(ORG)]: { status: 502 } }
    await expect(loadResearch(spanishUser)).rejects.toThrow('502')
  })
})
