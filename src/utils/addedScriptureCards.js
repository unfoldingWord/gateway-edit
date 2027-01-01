/**
 * Read-only scripture cards that the user added to the workspace (plans/add-scripture-card.md), and the places of all
 * added cards in its layout, including the Research card (plans/add-research-card.md).
 *
 * The saved list is `{ cards, nextCardNum }`. Each card has its cardNum and the scripture settings returned by
 * getScriptureFromUrl (title, server, owner, languageId, resourceId, ref and resourceLink).
 *
 * The saved positions are `{ [cardId]: { [breakpoint]: { x, y, w, h } } }`. They are kept separately from the workspace
 * layout, since that loses a card while it is hidden.
 */
import isEqual from 'deep-equal'

const FIRST_CARD_NUM = 3 // the workspace's own scripture cards are 0 to 2
const DEFAULT_REF = 'master'
const DEFAULT_WIDTH = { lg: 4, md: 4 } // in columns; other breakpoints use MIN_WIDTH
const DEFAULT_HEIGHT = 10
const MIN_WIDTH = 3
const MIN_HEIGHT = 4
const CARDS_PER_ROW = 3

// what ScriptureCard saves for each card, by its cardNum
const CARD_STORAGE_KEYS = [
  'scripturePaneConfig_',
  'scripturePaneTarget_',
  'scripturePaneFontSize_',
  'scripturePaneChapterView_',
]

export const RESEARCH_CARD_ID = 'resource_card_research'

/** what ResearchCard saves: its view and font size */
export const getResearchCardStorageKeys = () => [`chapterView_${RESEARCH_CARD_ID}`, `fontSize_${RESEARCH_CARD_ID}`]

export const EMPTY_ADDED_CARDS = { cards: [], nextCardNum: FIRST_CARD_NUM }

export const getAddedCardId = ({ cardNum }) => `scripture_card_${cardNum}`

export const getCardStorageKeys = ({ cardNum }) => CARD_STORAGE_KEYS.map(key => `${key}${cardNum}`)

/**
 * @param {object} addedCards - the saved list
 * @param {object} scripture - from getScriptureFromUrl
 * @return {{addedCards: object, card: object}} the new list and the card added to it
 */
export function addCard(addedCards, scripture) {
  const { cards = [], nextCardNum = FIRST_CARD_NUM } = addedCards || {}
  const card = { ...scripture, cardNum: nextCardNum }
  return {
    addedCards: { cards: [...cards, card], nextCardNum: nextCardNum + 1 }, // numbers are not reused
    card,
  }
}

export function removeCard(addedCards, cardId) {
  return { ...addedCards, cards: addedCards.cards.filter(card => getAddedCardId(card) !== cardId) }
}

/** cards added before isDefaultBranch was saved are on the default branch if they show master */
export const isCardOnDefaultBranch = ({ isDefaultBranch, ref }) => isDefaultBranch ?? ref === DEFAULT_REF

const isSameText = (a, b) => (a || '').toLowerCase() === (b || '').toLowerCase()

const isSameRepo = (a, b) => ['server', 'owner', 'languageId', 'resourceId'].every(key => isSameText(a[key], b[key]))

/**
 * finds a card that already shows the scripture
 * @param {object} scripture - from getScriptureFromUrl
 * @param {object[]} cards - cards in the saved list
 * @param {object[]} originalScriptures - what the original language card shows: the Greek and Hebrew bibles, with id. They
 *    are the latest release, so they also count as the default branch.
 * @return {string|null} id of the card
 */
export function findDuplicateCard(scripture, cards = [], originalScriptures = []) {
  const addedCard = cards.find(card => isSameRepo(card, scripture) && card.ref === scripture.ref)

  if (addedCard) {
    return getAddedCardId(addedCard)
  }

  const original = originalScriptures.find(item => (
    isSameRepo(item, scripture) && [DEFAULT_REF, item.ref].includes(scripture.ref)
  ))
  return original ? original.id : null
}

/**
 * gets the scripture of an original language repo
 * @param {string} repoUrl - such as `https://git.door43.org/api/v1/repos/unfoldingWord/hbo_uhb/contents?ref=v2.1.30`
 * @return {{server: string, owner: string, languageId: string, resourceId: string, ref: string}|null}
 */
export function parseOriginalRepoUrl(repoUrl) {
  try {
    const { origin, pathname, searchParams } = new URL(repoUrl)
    const [, owner, repo] = pathname.match(/^(?:\/api\/v1\/repos)?\/([^/]+)\/([^/]+)/)
    const [languageId, resourceId] = repo.split('_')
    return {
      server: origin,
      owner,
      languageId,
      resourceId,
      ref: searchParams.get('ref') || DEFAULT_REF,
    }
  } catch {
    return null
  }
}

/**
 * gives added cards that are missing from the layout their saved position, or a normal size at the bottom. Without this
 * the grid would make them 1 x 1.
 * @param {object|null} layouts - by breakpoint, or null for the default layout (see getDefaultLayoutRows)
 * @param {string[]} cardIds - added cards that are visible
 * @param {object} positions - the saved positions
 * @return {object|null} the same object if nothing is missing
 */
export function fillLayouts(layouts, cardIds, positions = {}) {
  if (!layouts || Array.isArray(layouts)) {
    return layouts
  }

  let filled = layouts

  Object.keys(layouts).forEach(breakpoint => {
    const layout = [...layouts[breakpoint]]

    cardIds.filter(id => !layout.some(({ i }) => i === id)).forEach(id => {
      const bottom = Math.max(0, ...layout.map(({ y, h }) => y + h))
      layout.push({
        x: 0,
        y: bottom,
        w: DEFAULT_WIDTH[breakpoint] || MIN_WIDTH,
        h: DEFAULT_HEIGHT,
        ...positions?.[id]?.[breakpoint],
        i: id,
        minW: MIN_WIDTH,
        minH: MIN_HEIGHT,
      })
    })

    if (layout.length > layouts[breakpoint].length) {
      filled = { ...filled, [breakpoint]: layout }
    }
  })
  return filled
}

/**
 * removes cards from the layout
 * @param {object|null} layouts
 * @param {string[]} cardIds
 */
export function removeFromLayouts(layouts, cardIds) {
  if (!layouts || Array.isArray(layouts)) {
    return layouts
  }
  return Object.keys(layouts).reduce((result, breakpoint) => ({
    ...result,
    [breakpoint]: layouts[breakpoint].filter(({ i }) => !cardIds.includes(i)),
  }), {})
}

/**
 * updates the saved positions from the layout; cards that are not in it (hidden) keep theirs
 * @param {object} positions
 * @param {object} layouts
 * @param {string[]} cardIds - added cards that are visible
 * @return {object} the same object if nothing changed
 */
export function updatePositions(positions, layouts, cardIds) {
  const updated = { ...positions }

  Object.keys(layouts || {}).forEach(breakpoint => {
    layouts[breakpoint].filter(({ i }) => cardIds.includes(i)).forEach(({
      i, x, y, w, h,
    }) => {
      updated[i] = { ...updated[i], [breakpoint]: { x, y, w, h } }
    })
  })
  return isEqual(updated, positions) ? positions : updated
}

/**
 * rows to add to the workspace's default layout (its layoutWidths and layoutHeights) for the added cards
 * @param {number} cardCount
 * @return {{widths: number[][], heights: number[][]}}
 */
export function getDefaultLayoutRows(cardCount) {
  const rows = Array(Math.ceil(cardCount / CARDS_PER_ROW)).fill(null)
  return {
    widths: rows.map(() => Array(CARDS_PER_ROW).fill(1)),
    heights: rows.map(() => [DEFAULT_HEIGHT]),
  }
}
