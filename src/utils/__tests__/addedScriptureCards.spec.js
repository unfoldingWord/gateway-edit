import {
  addCard,
  EMPTY_ADDED_CARDS,
  fillLayouts,
  findDuplicateCard,
  getAddedCardId,
  getDefaultLayoutRows,
  isCardOnDefaultBranch,
  parseOriginalRepoUrl,
  removeCard,
  removeFromLayouts,
  updatePositions,
  RESEARCH_CARD_ID,
} from '../addedScriptureCards'

const ult = {
  title: 'ULT', server: 'https://git.door43.org', owner: 'unfoldingWord', languageId: 'en', resourceId: 'ult', ref: 'master',
}
const ust = { ...ult, title: 'UST', resourceId: 'ust' }

describe('added cards list', () => {
  it('adds and removes cards without reusing numbers', () => {
    const first = addCard(EMPTY_ADDED_CARDS, ult)
    expect(first.card).toEqual({ ...ult, cardNum: 3 })
    expect(getAddedCardId(first.card)).toEqual('scripture_card_3')

    const second = addCard(first.addedCards, ust).addedCards
    const removed = removeCard(second, 'scripture_card_4')
    expect(removed.cards).toEqual([{ ...ult, cardNum: 3 }])
    expect(addCard(removed, ust).card.cardNum).toEqual(5)
    expect(EMPTY_ADDED_CARDS.cards).toEqual([])
  })
})

describe('isCardOnDefaultBranch', () => {
  it('uses what was saved, or master for cards saved without it', () => {
    expect(isCardOnDefaultBranch({ ref: 'main', isDefaultBranch: true })).toBe(true)
    expect(isCardOnDefaultBranch({ ref: 'master', isDefaultBranch: false })).toBe(false)
    expect(isCardOnDefaultBranch({ ref: 'master' })).toBe(true)
    expect(isCardOnDefaultBranch({ ref: 'v86' })).toBe(false)
  })
})

describe('findDuplicateCard', () => {
  const cards = [{ ...ult, cardNum: 3 }]
  const ugnt = {
    server: 'https://git.door43.org', owner: 'unfoldingWord', languageId: 'el-x-koine', resourceId: 'ugnt',
  }
  const originals = [{
    id: 'scripture_card_1',
    ...parseOriginalRepoUrl('https://git.door43.org/api/v1/repos/unfoldingWord/el-x-koine_ugnt/contents?ref=v0.34'),
  }]

  it('finds an added card with the same server, repo and branch', () => {
    expect(findDuplicateCard(ult, cards)).toEqual('scripture_card_3')
    expect(findDuplicateCard({ ...ult, owner: 'UnfoldingWord' }, cards)).toEqual('scripture_card_3')
    expect(findDuplicateCard({ ...ult, ref: 'v86' }, cards)).toBeNull()
    expect(findDuplicateCard({ ...ult, server: 'https://qa.door43.org' }, cards)).toBeNull()
    expect(findDuplicateCard(ust, cards)).toBeNull()
  })

  it('finds the original language card, unless another version is asked for', () => {
    expect(findDuplicateCard({ ...ugnt, ref: 'master' }, cards, originals)).toEqual('scripture_card_1')
    expect(findDuplicateCard({ ...ugnt, ref: 'v0.34' }, cards, originals)).toEqual('scripture_card_1')
    expect(findDuplicateCard({ ...ugnt, ref: 'v0.30' }, cards, originals)).toBeNull()
  })
})

describe('parseOriginalRepoUrl', () => {
  it('parses api and web urls', () => {
    const uhb = { server: 'https://git.door43.org', owner: 'unfoldingWord', languageId: 'hbo', resourceId: 'uhb' }
    expect(parseOriginalRepoUrl('https://git.door43.org/api/v1/repos/unfoldingWord/hbo_uhb/contents?ref=v2.1')).toEqual({ ...uhb, ref: 'v2.1' })
    expect(parseOriginalRepoUrl('https://git.door43.org/unfoldingWord/hbo_uhb')).toEqual({ ...uhb, ref: 'master' })
    expect(parseOriginalRepoUrl(null)).toBeNull()
    expect(parseOriginalRepoUrl('https://git.door43.org')).toBeNull()
  })
})

describe('layout', () => {
  const id = 'scripture_card_3'
  const other = { i: 'Literal Translation', x: 0, y: 0, w: 6, h: 10 }
  const layouts = { lg: [other], sm: [{ ...other, w: 3, y: 5 }] }

  it('puts a new card at the bottom, for every width', () => {
    const filled = fillLayouts(layouts, [id])
    expect(filled.lg[1]).toMatchObject({ i: id, x: 0, y: 10, w: 4, h: 10 })
    expect(filled.sm[1]).toMatchObject({ i: id, x: 0, y: 15, w: 3, h: 10 })
    expect(layouts.lg).toHaveLength(1)
    expect(fillLayouts(filled, [id])).toBe(filled)
    expect(fillLayouts(null, [id])).toBeNull()
  })

  it('puts a card back where it was before it was hidden', () => {
    const shown = { ...layouts, lg: [other, { i: id, x: 6, y: 2, w: 5, h: 7, minW: 3 }] }
    const positions = updatePositions({}, shown, [id])
    expect(positions).toEqual({ [id]: { lg: { x: 6, y: 2, w: 5, h: 7 } } })
    expect(updatePositions(positions, shown, [id])).toBe(positions)
    expect(updatePositions(positions, layouts, [id])).toBe(positions) // hidden
    expect(fillLayouts(layouts, [id], positions).lg[1]).toMatchObject({ i: id, x: 6, y: 2, w: 5, h: 7 })
    expect(removeFromLayouts(shown, [id])).toEqual(layouts)
  })

  it('has default rows for the added cards', () => {
    expect(getDefaultLayoutRows(0)).toEqual({ widths: [], heights: [] })
    expect(getDefaultLayoutRows(4)).toEqual({ widths: [[1, 1, 1], [1, 1, 1]], heights: [[10], [10]] })
  })
})

describe('Research card layout', () => {
  const layouts = { lg: [{ i: 'resource_card_tn', x: 0, y: 0, w: 4, h: 10 }] }

  it('gets a normal size at the bottom, after an added scripture card', () => {
    const { lg } = fillLayouts(layouts, ['scripture_card_3', RESEARCH_CARD_ID])
    expect(lg[2]).toMatchObject({ i: RESEARCH_CARD_ID, y: 20, w: 4, h: 10 })
  })

  it('goes back to where it was after being hidden', () => {
    const position = { x: 4, y: 2, w: 6, h: 12 }
    const shown = { lg: [...layouts.lg, { i: RESEARCH_CARD_ID, ...position }] }
    const positions = updatePositions({}, shown, [RESEARCH_CARD_ID])
    expect(fillLayouts(layouts, [RESEARCH_CARD_ID], positions).lg[1]).toMatchObject(position)
  })
})
