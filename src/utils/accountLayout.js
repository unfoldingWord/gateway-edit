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

const isBoolean = value => typeof value === 'boolean'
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

/** the scripture that a card shows, or null if it isn't complete */
function filterScripture(scripture) {
  const filtered = {
    ...pick(scripture, {
      title: isText, owner: isText, languageId: isText, resourceId: isText, ref: isText, originalLanguageOwner: isText,
      isDefaultBranch: isBoolean, disableWordPopover: isBoolean, userAdded: isBoolean,
    }),
    server: cleanServer(scripture?.server),
  }

  if (isText(scripture?.resourceLink)) {
    filtered.resourceLink = cleanLink(scripture.resourceLink)
  }
  return ['owner', 'languageId', 'resourceId', 'server'].every(key => filtered[key]) ? filtered : null
}

function filterCard(card) {
  const scripture = filterScripture(card)
  return scripture && Number.isInteger(card.cardNum) ? { cardNum: card.cardNum, ...scripture } : null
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
  'scriptureVersionHistory',
]

const HISTORY_KEY = 'scriptureVersionHistory' // recent scriptures of the workspace's own cards
const DEFAULT_FONT_SIZE = 100
const MAX_COLUMNS = 30

// what the workspace's own cards show until the user switches them: a scripture of the current organization
const DEFAULT_SCRIPTURE_TITLES = {
  TARGET_LITERAL: 'Literal Translation',
  ORIGINAL_SOURCE: 'Original Source',
  TARGET_SIMPLIFIED: 'Simplified Translation',
}
const isDefaultScripture = scripture => !!DEFAULT_SCRIPTURE_TITLES[scripture?.resourceId]

const isFontSize = value => Number.isFinite(value) && value > 0 && value <= 1000
const isColumns = value => Array.isArray(value) && value.length <= MAX_COLUMNS &&
  value.every(name => typeof name === 'string' && /^\w[\w ]{0,39}$/.test(name)) // names of columns, not their text

// each card saves these under its own key. The group is the number of a scripture card.
const CARD_SETTINGS = [
  { pattern: /^scripturePaneChapterView_(\d+)$/, isValid: isBoolean, isCustom: value => value },
  { pattern: /^chapterView_resource_card_research$/, isValid: isBoolean, isCustom: value => value },
  { pattern: /^scripturePaneFontSize_(\d+)$/, isValid: isFontSize, isCustom: value => value !== DEFAULT_FONT_SIZE },
  { pattern: /^fontSize_resource_card_[a-z]+$/, isValid: isFontSize, isCustom: value => value !== DEFAULT_FONT_SIZE },
  { pattern: /^markdownViewresource_card_[a-z]+$/, isValid: isBoolean },
  { pattern: /^filters_resource_card_[a-z]+$/, isValid: isColumns },
  // the scripture of one of the workspace's own cards
  { pattern: /^scripturePaneConfig_[0-2]$/, isScripture: true, isCustom: value => !isDefaultScripture(value) },
]

/** the organization and language that a card's scripture was chosen for. With others, the card goes back to its default. */
const getTargetKey = configKey => configKey.replace('Config', 'Target')
const isTargetKey = key => /^scripturePaneTarget_[0-2]$/.test(key)

const findCardSetting = key => CARD_SETTINGS.find(({ pattern }) => pattern.test(key))

/** keys to read for cardSettings */
export const isCardSettingKey = key => !!findCardSetting(key) || isTargetKey(key)

/** these are also changed without the user doing anything, such as when the cards open or the window is resized */
export const isAutomaticKey = key => (
  ['resourceLayout', 'addedScriptureCardPositions', HISTORY_KEY].includes(key) || key.startsWith('filters_')
)
/** checks if a change of this setting has to be saved in the account */
export const isAccountKey = key => ACCOUNT_KEYS.includes(key) || !!findCardSetting(key)

/** the user's place in the Bible changes all the time, so it is saved less often than the others */
export const REFERENCE_KEY = 'bibleReference'

/** api address of the repo that an added card shows */
export const getCardRepoUrl = ({ server, owner, languageId, resourceId }) => (
  `${cleanServer(server)}/api/v1/repos/${encodeURIComponent(owner)}/${encodeURIComponent(`${languageId}_${resourceId}`)}`
)

/**
 * gets the scriptures whose repos have to be checked before filterSettings
 * @return {{cards: object[], others: object[]}} added cards, and what the other cards show or showed
 */
export function getScripturesToCheck(settings) {
  const configs = Object.entries(settings?.cardSettings || {}).filter(([key]) => findCardSetting(key)?.isScripture)
  const others = [...configs.map(([, value]) => value), ...toArray(settings?.[HISTORY_KEY])]
  return {
    cards: toArray(settings?.addedScriptureCards?.cards).filter(isObject),
    others: others.filter(item => !isDefaultScripture(item) && filterScripture(item)),
  }
}

/**
 * TRICKY: a card can save the title of the scripture that it showed before, which may not be public, with the new one. So
 * the saved title is never sent. Once the scripture is shown, the card gets its real title.
 */
const replaceTitle = scripture => ({
  ...scripture,
  title: DEFAULT_SCRIPTURE_TITLES[scripture.resourceId] || `${scripture.owner}/${scripture.languageId}_${scripture.resourceId}`,
})

/** the scripture of one of the workspace's own cards, or undefined if it may not be sent or is no longer for this target */
function filterConfig(config, target, { owner, languageId }, isPublic) {
  const scripture = filterScripture(config)
  const isOldTarget = isObject(target) && (target.owner !== owner || target.languageId !== languageId)

  if (!scripture || isOldTarget) {
    return undefined
  }

  const isAllowed = isDefaultScripture(scripture) ? scripture.owner === owner : isPublic(config)
  return isAllowed ? replaceTitle(scripture) : undefined
}

function filterCardSettings(settings, localCardNums, isPublic) {
  const { cardSettings } = settings || {}

  return mapObject(cardSettings, (value, key) => {
    const type = findCardSetting(key)

    if (!type) {
      return undefined
    }

    if (type.isScripture) {
      return filterConfig(value, cardSettings[getTargetKey(key)], settings, isPublic)
    }

    const cardNum = key.match(type.pattern)[1]
    return type.isValid(value) && !(cardNum && localCardNums.includes(Number(cardNum))) ? value : undefined
  })
}

/** the recent scriptures. The default ones are left out, since the cards add those by themselves. */
const filterHistory = (history, isPublic) => toArray(history)
  .filter(item => !isDefaultScripture(item) && filterScripture(item) && isPublic(item)).map(item => replaceTitle(filterScripture(item)))

/**
 * gets the part of the settings that may be saved in the account
 * @param {object} settings - by key (see ACCOUNT_KEYS), and cardSettings with the ones of each card, also by key
 * @param {function} isPublic - (scripture) => true if its repo is public. Others are left out, since even the name of their
 *    repo could be confidential.
 * @return {{settings: object, localCardNums: number[], localKeys: string[], localLinks: string[]}} what was left out: added
 *    cards, scriptures of other cards (by key in cardSettings), and recent scriptures (by resourceLink)
 */
export function filterSettings(settings, isPublic = () => true) {
  const savedCards = toArray(settings?.addedScriptureCards?.cards).filter(isObject)
  const cards = savedCards.filter(card => isPublic(card)).map(filterCard).filter(Boolean)
  const localCards = savedCards.filter(card => !cards.some(({ cardNum }) => cardNum === card.cardNum))
  const localIds = localCards.map(getAddedCardId)
  const isIncluded = id => isText(id) && !localIds.includes(id)
  const { nextCardNum } = settings?.addedScriptureCards || {}
  const bibleReference = filterReference(settings?.bibleReference)

  const localCardNums = localCards.map(card => card.cardNum)
  const cardSettings = filterCardSettings(settings, localCardNums, isPublic)
  const history = filterHistory(settings?.[HISTORY_KEY], isPublic)
  const savedLinks = history.map(item => item.resourceLink)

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
      cardSettings,
      [HISTORY_KEY]: history,
      // these are left out if they aren't known, so that they don't replace the ones of this browser
      ...pick(settings, { owner: isText, languageId: isText }),
      ...(bibleReference && { bibleReference }),
    },
    localCardNums,
    localKeys: Object.keys(settings?.cardSettings || {}).filter(key => findCardSetting(key)?.isScripture && !cardSettings[key]),
    localLinks: toArray(settings?.[HISTORY_KEY]).map(item => item?.resourceLink).filter(link => link && !savedLinks.includes(link)),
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

/**
 * gets the settings of each card to put in this browser
 * @param {object} accountSettings - from filterSettings
 * @param {object} browserSettings - the settings of this browser
 * @param {object} local - what was left out of the account, from filterSettings
 * @param {string} server - of the app
 * @return {object} by key
 */
export function getBrowserCardSettings(accountSettings, browserSettings, { localKeys = [], localLinks = [] }, server) {
  const { cardSettings, owner, languageId } = accountSettings
  const result = { [HISTORY_KEY]: [
    ...accountSettings[HISTORY_KEY],
    ...toArray(browserSettings?.[HISTORY_KEY]).filter(item => localLinks.includes(item?.resourceLink)),
  ] }

  Object.keys(cardSettings).filter(key => !localKeys.includes(key)).forEach(key => {
    result[key] = cardSettings[key]

    if (findCardSetting(key).isScripture && owner && languageId) {
      result[getTargetKey(key)] = { server, owner, languageId } // so that the card keeps the scripture
    }
  })
  return result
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
    resourceLayout, minimizedCardIds, addedScriptureCards, hasResearchCard, cardSettings,
  } = settings
  const isAnyCustom = Object.entries(cardSettings).some(([key, value]) => findCardSetting(key).isCustom?.(value))

  if (minimizedCardIds.length || addedScriptureCards.cards.length || hasResearchCard || isAnyCustom) {
    return true
  }

  if (!resourceLayout) {
    return false
  }

  const items = Array.isArray(resourceLayout) ? resourceLayout : resourceLayout.lg
  const round = ({ x, w, h }) => [x, w, h].map(value => Math.round(value * 100))
  return !!items && !isEqual(items.map(round), getDefaultBoxes().map(round))
}
