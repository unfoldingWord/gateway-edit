/**
 * The card layout, organization, language and Bible reference as they are saved in the user's Door43 account (plans/save-layout-to-account.md).
 *
 * PRIVACY: only what filterSettings() returns may be sent. It copies known fields, so that nothing else about the user
 * can be sent by accident.
 */
import isEqual from 'deep-equal'
import { EMPTY_ADDED_CARDS, getAddedCardId } from '@utils/addedScriptureCards'

const MAX_TEXT_LENGTH = 200

/** the workspace's own cards, for its default layout (see generateLayouts in resource-workspace-rcl) */
export const DEFAULT_LAYOUT_WIDTHS = [[1, 1, 1], [2, 2], [1, 1.5, 1.5]]
export const DEFAULT_LAYOUT_HEIGHTS = [[5], [10, 10], [10, 10]]
const LAYOUT_COLUMNS = 12

const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value)
const isText = value => typeof value === 'string' && !!value && value.length <= MAX_TEXT_LENGTH
const toArray = value => (Array.isArray(value) ? value : [])

/** copies the fields that have the right type */
function pick(object, types) {
  return Object.keys(types).reduce((result, key) => (
    types[key](object?.[key]) ? { ...result, [key]: object[key] } : result
  ), {})
}

const mapObject = (object, getValue) => Object.keys(isObject(object) ? object : {}).reduce((result, key) => {
  const value = isText(key) ? getValue(object[key], key) : undefined
  return value === undefined ? result : { ...result, [key]: value }
}, {})

const BOX = { x: Number.isFinite, y: Number.isFinite, w: Number.isFinite, h: Number.isFinite }
const LAYOUT_ITEM = { i: isText, ...BOX, minW: Number.isFinite, minH: Number.isFinite }

function filterLayout(layout, isIncluded) {
  const filterItems = items => toArray(items).filter(item => isText(item?.i) && isIncluded(item.i)).map(item => pick(item, LAYOUT_ITEM))

  if (Array.isArray(layout)) { // the format of older versions
    return filterItems(layout)
  }
  return isObject(layout) ? mapObject(layout, filterItems) : null
}

/** the origin of a server's url, without any login; '' if it isn't a web address */
function cleanServer(server) {
  try {
    const { protocol, host } = new URL(server)
    return /^https?:$/.test(protocol) ? `${protocol}//${host}` : ''
  } catch {
    return ''
  }
}

/** removes any login, query and hash from a link, which can also be a path such as `unfoldingWord/en/ult/master` */
function cleanLink(link) {
  const path = String(link || '').replace(/[?#].*$/, '')
  return /^[a-z]+:/i.test(path) || path.includes('@') ? path.replace(/^([a-z]+:\/\/)?[^/@]*@/i, '$1') : path
}

/** the reference if it is complete, or null */
function filterReference(reference) {
  const isPart = value => isText(value) || Number.isInteger(value)
  const filtered = pick(reference, { bookId: isText, chapter: isPart, verse: isPart })
  return Object.keys(filtered).length === 3 ? filtered : null
}

function filterCard(card) {
  const filtered = {
    ...pick(card, {
      cardNum: Number.isInteger, title: isText, owner: isText, languageId: isText, resourceId: isText, ref: isText,
      isDefaultBranch: value => typeof value === 'boolean',
    }),
    server: cleanServer(card?.server),
  }

  if (isText(card?.resourceLink)) {
    filtered.resourceLink = cleanLink(card.resourceLink)
  }

  const isComplete = ['cardNum', 'owner', 'languageId', 'resourceId', 'server'].every(key => filtered[key] || filtered[key] === 0)
  return isComplete ? filtered : null
}

/** keys of the user's settings that are saved in the account */
export const ACCOUNT_KEYS = [
  'resourceLayout',
  'preCurrentLayout',
  'minimizedCardIds',
  'minimizedCardITitles',
  'addedScriptureCards',
  'addedScriptureCardPositions',
  'hasResearchCard',
  'owner',
  'languageId',
  'bibleReference',
]

/** the user's place in the Bible changes all the time, so it is saved less often than the others */
export const REFERENCE_KEY = 'bibleReference'

/** api address of the repo that an added card shows */
export const getCardRepoUrl = ({ server, owner, languageId, resourceId }) => (
  `${cleanServer(server)}/api/v1/repos/${encodeURIComponent(owner)}/${encodeURIComponent(`${languageId}_${resourceId}`)}`
)

/**
 * gets the part of the settings that may be saved in the account
 * @param {object} settings - by key (see ACCOUNT_KEYS)
 * @param {function} isPublic - (card) => true if the repo of an added card is public. Other cards are left out, since even
 *    the name of their repo could be confidential.
 * @return {{settings: object, localCardNums: number[]}} localCardNums are of the cards that were left out
 */
export function filterSettings(settings, isPublic = () => true) {
  const savedCards = toArray(settings?.addedScriptureCards?.cards).filter(isObject)
  const cards = savedCards.filter(card => isPublic(card)).map(filterCard).filter(Boolean)
  const localCards = savedCards.filter(card => !cards.some(({ cardNum }) => cardNum === card.cardNum))
  const localIds = localCards.map(getAddedCardId)
  const isIncluded = id => isText(id) && !localIds.includes(id)
  const { nextCardNum } = settings?.addedScriptureCards || {}
  const bibleReference = filterReference(settings?.bibleReference)

  return {
    settings: {
      resourceLayout: filterLayout(settings?.resourceLayout, isIncluded),
      preCurrentLayout: filterLayout(settings?.preCurrentLayout, isIncluded),
      minimizedCardIds: toArray(settings?.minimizedCardIds).filter(isIncluded),
      minimizedCardITitles: mapObject(settings?.minimizedCardITitles, (title, id) => (
        isIncluded(id) && isText(title) ? title : undefined
      )),
      addedScriptureCards: {
        cards,
        nextCardNum: Number.isInteger(nextCardNum) ? nextCardNum : EMPTY_ADDED_CARDS.nextCardNum,
      },
      addedScriptureCardPositions: mapObject(settings?.addedScriptureCardPositions, (boxes, id) => (
        isIncluded(id) ? mapObject(boxes, box => pick(box, BOX)) : undefined
      )),
      hasResearchCard: settings?.hasResearchCard === true,
      // these are left out if they aren't known, so that they don't replace the ones of this browser
      ...pick(settings, { owner: isText, languageId: isText }),
      ...(bibleReference && { bibleReference }),
    },
    localCardNums: localCards.map(card => card.cardNum),
  }
}

/**
 * adds the cards that are only in this browser to the settings from the account
 * @param {object} accountSettings - from filterSettings
 * @param {object} browserSettings - the settings of this browser
 * @param {number[]} localCardNums - cards that were left out of the account
 */
export function addLocalCards(accountSettings, browserSettings, localCardNums = []) {
  const localCards = toArray(browserSettings?.addedScriptureCards?.cards).filter(({ cardNum }) => localCardNums.includes(cardNum))

  return localCards.reduce((settings, card) => {
    const { cards, nextCardNum } = settings.addedScriptureCards
    const isTaken = cards.some(({ cardNum }) => cardNum === card.cardNum) // by a card added in another browser
    const cardNum = isTaken ? Math.max(nextCardNum, ...cards.map(item => item.cardNum + 1)) : card.cardNum
    const oldId = getAddedCardId(card)
    const id = getAddedCardId({ cardNum })
    const position = browserSettings.addedScriptureCardPositions?.[oldId]
    const isHidden = toArray(browserSettings.minimizedCardIds).includes(oldId)
    const title = browserSettings.minimizedCardITitles?.[oldId]

    return {
      ...settings,
      addedScriptureCards: { cards: [...cards, { ...card, cardNum }], nextCardNum: Math.max(nextCardNum, cardNum + 1) },
      addedScriptureCardPositions: { ...settings.addedScriptureCardPositions, ...(position && { [id]: position }) },
      minimizedCardIds: [...settings.minimizedCardIds, ...(isHidden ? [id] : [])],
      minimizedCardITitles: { ...settings.minimizedCardITitles, ...(title && { [id]: title }) },
    }
  }, accountSettings)
}

const isSameRepo = (a, b) => ['server', 'owner', 'languageId', 'resourceId', 'ref'].every(key => a[key] === b[key])

/**
 * gets the added cards whose number this browser used for another scripture, so its saved settings for that number are not
 * for them
 */
export function getReplacedCards(newSettings, browserSettings) {
  const oldCards = toArray(browserSettings?.addedScriptureCards?.cards)
  return newSettings.addedScriptureCards.cards.filter(card => (
    !oldCards.some(oldCard => oldCard.cardNum === card.cardNum && isSameRepo(oldCard, card))
  ))
}

/** the size and column of each card in the default layout of a wide window */
function getDefaultBoxes() {
  return DEFAULT_LAYOUT_WIDTHS.flatMap((row, rowIndex) => {
    const unit = LAYOUT_COLUMNS / row.reduce((sum, width) => sum + width, 0)
    let x = 0

    return row.map((width, index) => {
      const heights = DEFAULT_LAYOUT_HEIGHTS[rowIndex]
      const box = { x, w: width * unit, h: heights[index] ?? heights[0] }
      x += box.w
      return box
    })
  })
}

/**
 * checks if the user has changed the layout. The grid also saves the default layout, without the user changing it.
 * @param {object} settings - from filterSettings
 */
export function isCustomized(settings) {
  const {
    resourceLayout, minimizedCardIds, addedScriptureCards, hasResearchCard,
  } = settings

  if (minimizedCardIds.length || addedScriptureCards.cards.length || hasResearchCard) {
    return true
  }

  if (!resourceLayout) {
    return false
  }

  const items = Array.isArray(resourceLayout) ? resourceLayout : resourceLayout.lg
  const round = ({ x, w, h }) => [x, w, h].map(value => Math.round(value * 100))
  return !!items && !isEqual(items.map(round), getDefaultBoxes().map(round))
}
