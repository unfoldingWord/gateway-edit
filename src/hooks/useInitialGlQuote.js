import { useRef } from 'react'

/**
 * The initial GL Quote for a row dialog (tWL or tN add/edit), worked out when the dialog is shown:
 * the item's current GL Quote, or if it has none, the literal-bible text aligned to the row's
 * original-language quote. The literal bible may still be loading when the dialog is shown, so
 * that is tried again on each render until there is a value; after that the value is kept until
 * the dialog is shown again (or another row is shown).
 * @param {object} params
 * @param {boolean} params.open - the dialog is shown
 * @param {*} [params.resetKey] - work it out again when this changes while shown (e.g. another row)
 * @param {string} [params.itemGlQuote] - the item's current GL Quote (tWL: from the list)
 * @param {function} [params.getAlignedGlQuote] - () => string: the literal-bible text aligned to the
 *    row's quote, '' when it can't be worked out (yet)
 * @return {string} the initial GL Quote, '' while closed or when there is none (yet)
 */
export default function useInitialGlQuote({
  open, resetKey, itemGlQuote, getAlignedGlQuote,
}) {
  const key = open ? `open|${resetKey ?? ''}` : ''
  const stateRef = useRef({ key, value: '' })

  if (stateRef.current.key !== key) {
    stateRef.current = { key, value: '' }
  }

  if (open && !stateRef.current.value) {
    stateRef.current.value = (itemGlQuote || '').trim() || getAlignedGlQuote?.() || ''
  }
  return open ? stateRef.current.value : ''
}
