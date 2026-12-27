import {
  useCallback, useEffect, useRef,
} from 'react'

/**
 * Fills in an empty GL Quote when a dialog opens, from getCandidate (e.g. the literal-bible text
 * aligned to the row's quote). The literal bible may still be loading when the dialog opens, so it
 * keeps trying on each render until there is a value, then stops. It also stops once the user
 * changes the GL Quote, so it never overwrites what they typed (or cleared).
 * @param {object} params
 * @param {boolean} params.open - the dialog is open
 * @param {*} [params.resetKey] - fill in again when this changes while open (e.g. another row)
 * @param {string} params.glQuote
 * @param {function} params.setGlQuote
 * @param {function} params.getCandidate - () => string, '' when it can't be worked out yet
 * @return {function} setter for the user's own changes to the GL Quote
 */
export default function usePrefillGlQuote({
  open, resetKey, glQuote, setGlQuote, getCandidate,
}) {
  const doneRef = useRef(false)
  // start again when the dialog opens or another row is shown (checked during render, so this
  // render already tries)
  const key = open ? `open|${resetKey ?? ''}` : ''
  const keyRef = useRef(key)
  if (keyRef.current !== key) {
    keyRef.current = key
    doneRef.current = false
  }

  const candidate = (open && !doneRef.current && !(glQuote || '').trim()) ? (getCandidate?.() || '') : ''

  useEffect(() => {
    if (candidate && !doneRef.current) {
      doneRef.current = true
      setGlQuote(candidate)
    }
  }, [candidate]) // eslint-disable-line react-hooks/exhaustive-deps

  return useCallback((value) => {
    doneRef.current = true
    setGlQuote(value)
  }, [setGlQuote])
}
