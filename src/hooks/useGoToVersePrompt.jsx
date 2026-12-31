import { useRef, useState } from 'react'
import { ALL_BIBLE_BOOKS } from '@common/BooksOfTheBible'

/**
 * Asks before going to a verse that the user clicked in a scripture card. It is a warning if any card has unsaved
 * changes, since going to the verse loses them.
 * @param {object} params
 * @param {string} params.bookId
 * @param {object} params.currentReference - { chapter, verse } that the cards show
 * @param {function} params.discardUnsavedChanges - clears the unsaved status of all the cards
 * @param {function} params.goToVerse - called with { chapter, verse } if the user continues
 * @param {boolean} params.savedChanges - false if any card has unsaved changes
 * @param {function} params.translate
 * @return {{ onVerseSelect: function, promptProps: object|null }} onVerseSelect is called with
 *   { chapter, verse }, and returns a promise of true if the user continues, or false if they stay. promptProps are for
 *   PromptDialog, null if not asking
 */
export default function useGoToVersePrompt({
  bookId,
  currentReference,
  discardUnsavedChanges,
  goToVerse,
  savedChanges,
  translate,
}) {
  const [verseToConfirm, setVerseToConfirm] = useState(null) // { chapter, verse } that the user clicked
  const answerRef = useRef(null) // to resolve the promise of onVerseSelect

  const getReferenceText = ({ chapter, verse }) => `${ALL_BIBLE_BOOKS[bookId] || bookId} ${chapter}:${verse}`

  const onVerseSelect = selectedVerse => new Promise((resolve) => {
    answerRef.current = resolve
    setVerseToConfirm(selectedVerse)
  })

  function onStay() {
    setVerseToConfirm(null)
    answerRef.current(false)
  }

  function onContinue() {
    // TRICKY - do these together, without awaiting: the cards drop their edits when the verse changes
    setVerseToConfirm(null)
    discardUnsavedChanges()
    goToVerse(verseToConfirm)
    answerRef.current(true)
  }

  // TRICKY - savedChanges can change while asking: clicking the verse also ends a text edit in another card, and that
  // card reports its change a moment later
  const type = savedChanges ? 'confirm' : 'unsaved'

  const promptProps = verseToConfirm && {
    open: true,
    isWarning: !savedChanges,
    title: translate(`go_to_verse.${type}_title`, { reference: getReferenceText(verseToConfirm) }),
    content: translate(`go_to_verse.${type}_message`, {
      reference: getReferenceText(verseToConfirm),
      current: getReferenceText(currentReference),
    }),
    noText: translate(`go_to_verse.${type}_stay`),
    yesText: translate(`go_to_verse.${type}_continue`),
    onClose: onStay,
    onNo: onStay,
    onYes: onContinue,
    translate,
  }

  return { onVerseSelect, promptProps }
}
