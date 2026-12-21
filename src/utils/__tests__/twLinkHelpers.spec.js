import {
  checkTags,
  checkTwArticleExists,
  clearTwArticleCache,
  parseTwLink,
  splitTags,
} from '../twLinkHelpers'
import translations from '../../common/translation.json'

/**
 * render check messages ({ key, params }) to English, as translate() would;
 * throws if a key is missing from translation.json
 */
function render(check) {
  return (check.messages || []).map(({ key, params = {} }) => {
    if (!translations[key]) {
      throw new Error(`missing translation for ${key}`)
    }
    return Object.entries(params)
      .reduce((text, [name, value]) => text.split(`{{${name}}}`).join(String(value)), translations[key])
  }).join('; ')
}


describe('parseTwLink', () => {
  it('parses a valid link', () => {
    expect(parseTwLink('rc://*/tw/dict/bible/kt/god')).toEqual({
      status: 'valid',
      languageId: '*',
      category: 'kt',
      article: 'god',
      path: 'bible/kt/god.md',
    })
  })

  it('accepts names and other, a language code and surrounding spaces', () => {
    expect(parseTwLink(' rc://en/tw/dict/bible/names/paul ').path).toEqual('bible/names/paul.md')
    expect(parseTwLink('rc://*/tw/dict/bible/other/servant').status).toEqual('valid')
  })

  it('treats a missing value as empty', () => {
    expect(parseTwLink('')).toEqual({ status: 'empty' })
    expect(parseTwLink('   ')).toEqual({ status: 'empty' })
    expect(parseTwLink(undefined)).toEqual({ status: 'empty' })
  })

  it('rejects malformed links', () => {
    [
      'god',
      'kt/god',
      'rc://*/tw/dict/bible/kt/',
      'rc://*/ta/man/translate/figs-metaphor',
      'rc://*/tw/dict/bible/kt/god/extra',
      'https://git.door43.org/unfoldingWord/en_tw/src/branch/master/bible/kt/god.md',
      'rc://*/tw/dict/bible/kt/god now',
    ].forEach(link => {
      const result = parseTwLink(link)
      expect(result.status).toEqual('invalid')
      expect(render(result)).toMatch(/should look like/)
    })
  })

  it('rejects unknown categories', () => {
    const result = parseTwLink('rc://*/tw/dict/bible/people/paul')
    expect(result.status).toEqual('invalid')
    expect(render(result)).toMatch(/kt, names, other/)
  })
})

describe('checkTwArticleExists', () => {
  const params = {
    server: 'https://git.door43.org',
    owner: 'unfoldingWord',
    languageId: 'en',
    path: 'bible/kt/god.md',
  }

  beforeEach(() => clearTwArticleCache())

  it('returns true when the article is found and asks the contents API for it', async () => {
    const fetchFn = jest.fn(() => Promise.resolve({ ok: true, status: 200 }))
    await expect(checkTwArticleExists({ ...params, ref: 'master', token: 'abc', fetchFn })).resolves.toBe(true)
    expect(fetchFn).toHaveBeenCalledWith(
      'https://git.door43.org/api/v1/repos/unfoldingWord/en_tw/contents/bible/kt/god.md?ref=master',
      { headers: { Authorization: 'token abc' } },
    )
  })

  it('returns false for 404 and caches the answer', async () => {
    const fetchFn = jest.fn(() => Promise.resolve({ ok: false, status: 404 }))
    await expect(checkTwArticleExists({ ...params, fetchFn })).resolves.toBe(false)
    await expect(checkTwArticleExists({ ...params, fetchFn })).resolves.toBe(false)
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it('returns null when the check fails, and tries again next time', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    const fetchFn = jest.fn()
      .mockImplementationOnce(() => Promise.reject(new Error('offline')))
      .mockImplementationOnce(() => Promise.resolve({ ok: false, status: 500 }))
      .mockImplementationOnce(() => Promise.resolve({ ok: true, status: 200 }))
    await expect(checkTwArticleExists({ ...params, fetchFn })).resolves.toBeNull()
    await expect(checkTwArticleExists({ ...params, fetchFn })).resolves.toBeNull()
    await expect(checkTwArticleExists({ ...params, fetchFn })).resolves.toBe(true)
    expect(fetchFn).toHaveBeenCalledTimes(3)
    warn.mockRestore()
  })

  it('sends no Authorization header without a token', async () => {
    const fetchFn = jest.fn(() => Promise.resolve({ ok: true, status: 200 }))
    await checkTwArticleExists({ ...params, fetchFn })
    expect(fetchFn.mock.calls[0][1]).toEqual({ headers: {} })
  })
})

describe('splitTags', () => {
  it('splits on ; and drops spaces and empty parts', () => {
    expect(splitTags('keyterm; name')).toEqual(['keyterm', 'name'])
    expect(splitTags('keyterm;name;')).toEqual(['keyterm', 'name'])
    expect(splitTags('')).toEqual([])
    expect(splitTags(undefined)).toEqual([])
  })
})

describe('checkTags', () => {
  const KT = 'rc://*/tw/dict/bible/kt/god'
  const NAMES = 'rc://*/tw/dict/bible/names/paul'
  const OTHER = 'rc://*/tw/dict/bible/other/servant'

  it('accepts the tags used in the tWL data for each category', () => {
    expect(checkTags('keyterm', KT)).toEqual({ status: 'ok' })
    expect(checkTags('keyterm; name', KT)).toEqual({ status: 'ok' })
    expect(checkTags('name', NAMES)).toEqual({ status: 'ok' })
    expect(checkTags('', OTHER)).toEqual({ status: 'empty' })
  })

  it('warns about unknown tags, such as the typo names', () => {
    const result = checkTags('names', NAMES)
    expect(result.status).toEqual('invalid')
    expect(render(result)).toMatch(/Unknown tag "names"; use keyterm or name/)
  })

  it('lists several unknown tags in one message', () => {
    expect(render(checkTags('foo; bar', ''))).toEqual('Unknown tags "foo", "bar"; use keyterm or name')
  })

  it('warns about a tag listed twice', () => {
    expect(render(checkTags('name; name', NAMES))).toMatch(/"name" is listed more than once/)
  })

  it('warns when the tags do not fit the TWLink category', () => {
    expect(render(checkTags('', KT))).toMatch(/kt links are tagged "keyterm"/)
    expect(render(checkTags('keyterm', NAMES))).toMatch(/names links are tagged "name"/)
    expect(render(checkTags('keyterm', OTHER))).toMatch(/other links usually have no tags/)
  })

  it('lists every problem', () => {
    const result = checkTags('nmae', KT)
    expect(render(result)).toMatch(/Unknown tag "nmae"/)
    expect(render(result)).toMatch(/kt links are tagged "keyterm"/)
  })

  it('checks the tags alone when the TWLink is empty or malformed', () => {
    expect(checkTags('keyterm', '')).toEqual({ status: 'ok' })
    expect(checkTags('keyterm', 'god')).toEqual({ status: 'ok' })
    expect(checkTags('foo', '').status).toEqual('invalid')
  })
})
