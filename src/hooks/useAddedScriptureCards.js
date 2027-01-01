import { useContext, useEffect, useState } from 'react'
import { isOriginalBible } from 'single-scripture-rcl'
import { StoreContext } from '@context/StoreContext'
import { getLocalStorageItem, getUserKey } from '@hooks/useUserLocalStorage'
import {
  addCard,
  EMPTY_ADDED_CARDS,
  fillLayouts,
  findDuplicateCard,
  getAddedCardId,
  getCardStorageKeys,
  getResearchCardStorageKeys,
  parseOriginalRepoUrl,
  removeCard,
  removeFromLayouts,
  RESEARCH_CARD_ID,
  updatePositions,
} from '@utils/addedScriptureCards'

const ORIGINAL_CARD_NUM = 1
const ORIGINAL_CARD_ID = `scripture_card_${ORIGINAL_CARD_NUM}`

/**
 * Manages the cards that the user added, which are read-only scripture cards and the Research card: the list, and their
 * place in the workspace layout.
 */
export default function useAddedScriptureCards() {
  const {
    state: {
      currentLayout,
      greekRepoUrl,
      hebrewRepoUrl,
      loggedInUser,
      useUserLocalStorage,
    },
    actions: { setCurrentLayout },
  } = useContext(StoreContext)
  const [addedCards, setAddedCards] = useUserLocalStorage('addedScriptureCards', EMPTY_ADDED_CARDS)
  const [positions, setPositions] = useUserLocalStorage('addedScriptureCardPositions', {})
  const [hasResearchCard, setHasResearchCard] = useUserLocalStorage('hasResearchCard', false)
  const [newCardId, setNewCardId] = useState(null) // to scroll to it
  const cards = addedCards?.cards || []
  const cardIds = [...cards.map(getAddedCardId), ...(hasResearchCard ? [RESEARCH_CARD_ID] : [])]

  useEffect(() => {
    if (newCardId) {
      // wait for the grid to move the card to its place
      const timer = setTimeout(() => {
        document.getElementById(newCardId)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        setNewCardId(null)
      }, 500)
      return () => clearTimeout(timer)
    }
  }, [newCardId])

  function addScriptureCard(scripture) {
    const { addedCards: newAddedCards, card } = addCard(addedCards, scripture)
    setAddedCards(newAddedCards)
    setNewCardId(getAddedCardId(card))
  }

  /** clears the place and settings of a card that is being removed */
  function forgetCard(cardId, storageKeys) {
    const { [cardId]: _removed, ...otherPositions } = positions
    setPositions(otherPositions)
    setCurrentLayout(removeFromLayouts(currentLayout, [cardId]))
    storageKeys.forEach(key => localStorage.removeItem(getUserKey(loggedInUser, key)))
  }

  function removeScriptureCard(cardId) {
    const card = cards.find(item => getAddedCardId(item) === cardId)

    if (card) {
      setAddedCards(removeCard(addedCards, cardId))
      forgetCard(cardId, getCardStorageKeys(card))
    }
  }

  /** adds the Research card if there is none, and scrolls to it */
  function showResearchCard() {
    setHasResearchCard(true)
    setNewCardId(RESEARCH_CARD_ID)
  }

  function removeResearchCard() {
    setHasResearchCard(false)
    forgetCard(RESEARCH_CARD_ID, getResearchCardStorageKeys())
  }

  /** the id of a card that already shows the scripture, or null */
  function findDuplicate(scripture) {
    // the user can switch the original language card to another scripture, which ScriptureCard saves
    const shown = getLocalStorageItem(getUserKey(loggedInUser, `scripturePaneConfig_${ORIGINAL_CARD_NUM}`))
    const isShowingOriginal = !shown || isOriginalBible(shown.resourceId)
    const originalScriptures = isShowingOriginal ?
      [greekRepoUrl, hebrewRepoUrl].map(parseOriginalRepoUrl).filter(Boolean).map(item => ({ ...item, id: ORIGINAL_CARD_ID })) :
      []
    return findDuplicateCard(scripture, cards, originalScriptures)
  }

  /** the layout to show, with a place for every visible added card */
  function getLayout(visibleCards) {
    return fillLayouts(currentLayout, visibleCards.map(({ id }) => id).filter(id => cardIds.includes(id)), positions)
  }

  /** saves the layout after the user or the grid changes it */
  function onLayoutChange(layouts) {
    setCurrentLayout(layouts)
    const newPositions = updatePositions(positions, layouts, cardIds)

    if (newPositions !== positions) {
      setPositions(newPositions)
    }
  }

  /**
   * for restoring a hidden card, which brings back an older layout: leaves the added cards out of it, so getLayout puts
   * them where they were last
   */
  function restoreLayout(layouts) {
    setCurrentLayout(removeFromLayouts(layouts, cardIds))
  }

  return {
    addScriptureCard,
    cards,
    findDuplicate,
    getLayout,
    hasResearchCard,
    onLayoutChange,
    removeResearchCard,
    removeScriptureCard,
    restoreLayout,
    showResearchCard,
  }
}
