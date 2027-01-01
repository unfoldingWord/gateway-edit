import {
  addLocalCards, filterSettings, getBrowserCardSettings, getScripturesToCheck, getCardRepoUrl, getReplacedCards, isCustomized,
} from '../accountLayout'

const server = 'https://git.door43.org'
const ult = {
  cardNum: 3, title: 'ULT', server, owner: 'unfoldingWord', languageId: 'en', resourceId: 'ult', ref: 'master',
  resourceLink: 'unfoldingWord/en/ult/master', isDefaultBranch: true,
}
const secret = { ...ult, cardNum: 4, title: 'Secret Bible', owner: 'secretOrg' }
const item = (i, x = 0, w = 4, h = 5) => ({ i, x, y: 0, w, h, minW: 3, minH: 4 })
const settings = {
  resourceLayout: { lg: [item('tn'), item('scripture_card_3'), item('scripture_card_4')] },
  preCurrentLayout: { lg: [item('scripture_card_4')] },
  minimizedCardIds: ['tn', 'scripture_card_4'],
  minimizedCardITitles: { tn: 'Notes', scripture_card_4: 'Secret Bible' },
  addedScriptureCards: { cards: [ult, secret], nextCardNum: 5 },
  addedScriptureCardPositions: { scripture_card_4: { lg: { x: 1, y: 2, w: 3, h: 4 } } },
  hasResearchCard: true,
}
const isPublic = ({ owner }) => owner !== 'secretOrg'

describe('filterSettings', () => {
  it('leaves out every trace of cards for repos that are not public', () => {
    const { settings: filtered, localCardNums } = filterSettings(settings, isPublic)
    expect(JSON.stringify(filtered)).not.toMatch(/secret|scripture_card_4/i)
    expect(localCardNums).toEqual([4])
    expect(filtered.addedScriptureCards).toEqual({ cards: [ult], nextCardNum: 5 })
    expect(filtered.resourceLayout.lg).toEqual([item('tn'), item('scripture_card_3')])
  })

  it('drops settings and fields that are not known', () => {
    const { settings: filtered } = filterSettings({
      ...settings,
      bibleReference: { bookId: 'mat', chapter: '1', verse: '2', note: 'PRIVATE' }, selectedQuote: 'PRIVATE', email: 'PRIVATE',
      resourceLayout: { lg: [{ ...item('tn'), note: 'PRIVATE', x: 'PRIVATE' }], other: 'PRIVATE' },
      addedScriptureCards: { cards: [{ ...ult, token: 'PRIVATE', ref: { a: 'PRIVATE' } }], email: 'PRIVATE', nextCardNum: 4 },
      addedScriptureCardPositions: { scripture_card_3: { lg: { x: 1, note: 'PRIVATE' } } },
      minimizedCardITitles: { tn: { a: 'PRIVATE' } },
    })
    expect(JSON.stringify(filtered)).not.toContain('PRIVATE')
    expect(filtered.bibleReference).toEqual({ bookId: 'mat', chapter: '1', verse: '2' })
    expect(filtered.addedScriptureCards.cards).toHaveLength(1)
  })

  it('removes logins, tokens and queries from links', () => {
    const { settings: filtered } = filterSettings({
      addedScriptureCards: {
        cards: [
          { ...ult, server: 'https://me:pw@git.door43.org/?token=abc', resourceLink: 'https://me:pw@git.door43.org/a/en_ult?token=abc#x' },
          { ...ult, cardNum: 5, resourceLink: 'unfoldingWord/en/ult/master?token=abc' },
        ],
      },
    })

    expect(filtered.addedScriptureCards.cards).toEqual([
      { ...ult, resourceLink: 'https://git.door43.org/a/en_ult' },
      { ...ult, cardNum: 5 },
    ])
  })

  it('keeps the verse or chapter view of each card, but not of cards that are left out', () => {
    const { settings: filtered } = filterSettings({
      ...settings,
      cardSettings: {
        scripturePaneChapterView_0: true, scripturePaneChapterView_3: false, scripturePaneChapterView_4: true,
        scripturePaneChapterView_1: 'PRIVATE', chapterView_resource_card_research: true, scripturePaneConfig_0: 'PRIVATE',
      },
    }, isPublic)

    expect(filtered.cardSettings).toEqual({
      scripturePaneChapterView_0: true, scripturePaneChapterView_3: false, chapterView_resource_card_research: true,
    })
  })

  describe('scriptures of the other cards', () => {
    const literal = { ...ult, cardNum: undefined, title: 'Secret title', owner: 'org', resourceId: 'TARGET_LITERAL', resourceLink: 'org/en/TARGET_LITERAL/master' }
    const ust = { ...ult, title: 'Secret title of the one before', resourceId: 'ust', resourceLink: 'unfoldingWord/en/ust/master', userAdded: true }
    const hidden = { ...secret, resourceLink: 'secretOrg/en/ult/master', userAdded: true }
    const target = { server, owner: 'org', languageId: 'en' }
    const chosen = {
      owner: 'org', languageId: 'en',
      scriptureVersionHistory: [literal, { ...ust, token: 'PRIVATE' }, hidden, { url: 'https://x/secret', title: 'secret' }],
      cardSettings: {
        scripturePaneConfig_0: literal, scripturePaneTarget_0: target,
        scripturePaneConfig_1: { ...ust, token: 'PRIVATE' }, scripturePaneTarget_1: target,
        scripturePaneConfig_2: hidden, scripturePaneTarget_2: target, scripturePaneConfig_4: hidden,
      },
    }
    const filtered = filterSettings(chosen, isPublic)

    it('leaves out what is not public, and titles that may come from there', () => {
      expect(JSON.stringify(filtered.settings)).not.toMatch(/secret|PRIVATE/i)
      expect(Object.keys(filtered.settings.cardSettings)).toEqual(['scripturePaneConfig_0', 'scripturePaneConfig_1'])
      expect(filtered.settings.scriptureVersionHistory.map(({ title }) => title)).toEqual(['unfoldingWord/en_ust'])
      expect(filtered.localKeys).toEqual(['scripturePaneConfig_2'])
      expect(getScripturesToCheck(chosen).others.map(({ owner }) => owner)).toEqual(['unfoldingWord', 'secretOrg', 'unfoldingWord', 'secretOrg'])
    })

    it('puts them in a browser, and keeps what is only there', () => {
      expect(filterSettings(filtered.settings).settings).toEqual(filtered.settings) // the same when read back
      const result = getBrowserCardSettings(filtered.settings, chosen, filtered, server)
      expect(result.scripturePaneConfig_1).toMatchObject({ resourceId: 'ust' })
      expect(result.scripturePaneTarget_1).toEqual(target)
      expect(result.scripturePaneConfig_2).toBeUndefined()
      expect(result.scriptureVersionHistory.map(({ title }) => title)).toEqual(['unfoldingWord/en_ust', 'Secret title', 'Secret Bible'])
      expect(getBrowserCardSettings(filtered.settings, {}, {}, server).scriptureVersionHistory).toHaveLength(1)
    })

    it('leaves out a scripture that was chosen for another organization', () => {
      expect(filterSettings({ ...chosen, owner: 'other' }, isPublic).settings.cardSettings).toEqual({})
    })
  })

  it('keeps font sizes, the Markdown view and columns only if they are valid', () => {
    const cardSettings = {
      scripturePaneFontSize_0: 120, fontSize_resource_card_tn: 90, markdownViewresource_card_tn: false,
      filters_resource_card_tn: ['Reference', 'SupportReference', 'Note'],
    }
    const filter = values => filterSettings({ cardSettings: values }).settings.cardSettings
    expect(filter(cardSettings)).toEqual(cardSettings)
    expect(filter({
      scripturePaneFontSize_0: 'x', fontSize_resource_card_tn: -1, markdownViewresource_card_tn: 1,
      filters_resource_card_tn: ['Note', 'some text, from a note'], headers_resource_card_tn: ['Note'],
    })).toEqual({})
  })

  it('keeps the organization, language and reference only if they are complete', () => {
    const place = { owner: 'org', languageId: 'es-419', bibleReference: { bookId: 'jhn', chapter: 3, verse: '16-17' } }
    expect(filterSettings(place).settings).toMatchObject(place)
    const { settings: filtered } = filterSettings({ owner: '', languageId: 5, bibleReference: { bookId: 'jhn', chapter: '3' } })
    expect(Object.keys(filtered)).not.toEqual(expect.arrayContaining(['owner']))
    expect(filtered.languageId).toBeUndefined()
    expect(filtered.bibleReference).toBeUndefined()
  })

  it('accepts anything, since the user can edit the file', () => {
    const empty = filterSettings(null).settings
    expect(empty).toMatchObject({ resourceLayout: null, minimizedCardIds: [], hasResearchCard: false })
    expect(filterSettings({
      resourceLayout: 5, minimizedCardIds: 'x', addedScriptureCards: { cards: [null, {}, 'x'] }, addedScriptureCardPositions: [],
    }).settings).toEqual(empty)
    expect(filterSettings(settings).settings).toEqual(filterSettings(filterSettings(settings).settings).settings)
  })
})

describe('addLocalCards', () => {
  const account = filterSettings(settings, isPublic).settings

  it('keeps a card that is only in this browser, with its place', () => {
    const merged = addLocalCards(account, settings, [4])
    expect(merged.addedScriptureCards).toEqual({ cards: [ult, secret], nextCardNum: 5 })
    expect(merged.minimizedCardIds).toEqual(['tn', 'scripture_card_4'])
    expect(merged.addedScriptureCardPositions.scripture_card_4).toBeTruthy()
  })

  it('gives it another number if a card from another browser has it', () => {
    const other = { ...ult, cardNum: 4, resourceId: 'ust' }
    const merged = addLocalCards({ ...account, addedScriptureCards: { cards: [other], nextCardNum: 5 } }, settings, [4])
    expect(merged.addedScriptureCards).toEqual({ cards: [other, { ...secret, cardNum: 5 }], nextCardNum: 6 })
    expect(getReplacedCards(merged, settings).map(({ cardNum }) => cardNum)).toEqual([4, 5])
  })

  it('does not bring back a card that was removed in another browser', () => {
    expect(addLocalCards({ ...account, addedScriptureCards: { cards: [], nextCardNum: 5 } }, settings, []).addedScriptureCards.cards).toEqual([])
  })
})

describe('isCustomized', () => {
  const layout = [
    item('a', 0), item('b', 4), item('c', 8), item('d', 0, 6, 10), item('e', 6, 6, 10),
    item('f', 0, 3, 10), item('g', 3, 4.5, 10), item('h', 7.5, 4.5, 10),
  ]
  const check = changes => isCustomized(filterSettings({ resourceLayout: { lg: layout }, ...changes }).settings)

  it('is false for the default layout, and true after any change', () => {
    expect(check({})).toBe(false)
    expect(check({ resourceLayout: null })).toBe(false)
    expect(check({ resourceLayout: { lg: [{ ...layout[0], w: 5 }, ...layout.slice(1)] } })).toBe(true)
    expect(check({ minimizedCardIds: ['tn'] })).toBe(true)
    expect(check({ hasResearchCard: true })).toBe(true)
  })
})

it('getCardRepoUrl', () => {
  expect(getCardRepoUrl(ult)).toBe(`${server}/api/v1/repos/unfoldingWord/en_ult`)
})
