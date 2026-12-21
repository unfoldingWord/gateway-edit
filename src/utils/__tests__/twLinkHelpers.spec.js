import {
  checkTwArticleExists,
  clearTwArticleCache,
  parseTwLink,
} from '../twLinkHelpers'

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
      expect(result.message).toMatch(/should look like/)
    })
  })

  it('rejects unknown categories', () => {
    const result = parseTwLink('rc://*/tw/dict/bible/people/paul')
    expect(result.status).toEqual('invalid')
    expect(result.message).toMatch(/kt, names, other/)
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
