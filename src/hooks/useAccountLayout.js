import { useEffect, useRef, useState } from 'react'
import { onUserSettingChange } from '@hooks/useUserLocalStorage.jsx' // jest needs the extension
import { isAccountKey, isAutomaticKey } from '@utils/accountLayout'
import { createAccountLayoutSync } from '@utils/accountLayoutSync'

const GESTURE_TIME = 1000 // in milliseconds

/**
 * Loads the user's card layout, organization, language and Bible reference from their Door43 account after login, and saves them there when
 * they change.
 * @param {object} params
 * @param {string} params.server
 * @param {string} params.username - '' if not logged in
 * @param {string} params.token - login token
 * @return {{revision: number, isReady: boolean, problem: string|null}} revision changes when the settings in localStorage
 *    were replaced and have to be read again. The cards must not open until isReady.
 */
export default function useAccountLayout({ server, username, token }) {
  const key = username && token ? `${server}|${username}` : ''
  const [revision, setRevision] = useState(0)
  const [loadedKey, setLoadedKey] = useState('')
  const [readyKey, setReadyKey] = useState('')
  const [problem, setProblem] = useState(null)
  const tokensRef = useRef({}) // by key: a user's token is still needed to save their last changes after they log out

  if (key) {
    tokensRef.current[key] = token
  }

  useEffect(() => {
    if (!key) {
      return
    }

    let lastGesture = 0 // when a mouse button or finger was last lifted, which ends a move or resize, or a key pressed
    const sync = createAccountLayoutSync({
      server,
      username,
      getToken: () => tokensRef.current[key],
      onReady: () => {
        setRevision(value => value + 1)
        setLoadedKey(key)
      },
      onProblem: setProblem,
    })

    const removeListener = onUserSettingChange((changedUser, changedKey, value) => {
      const isAutomatic = isAutomaticKey(changedKey) && value !== null && (Date.now() - lastGesture > GESTURE_TIME)

      if (changedUser === username && isAccountKey(changedKey) && !isAutomatic) {
        sync.onChange(changedKey)
      }
    })

    const onGesture = () => {
      lastGesture = Date.now()
    }

    const onHide = () => {
      if (document.visibilityState === 'hidden') {
        sync.save(true)
      }
    }

    const onOnline = () => sync.save()

    window.addEventListener('mouseup', onGesture, true)
    window.addEventListener('touchend', onGesture, true)
    window.addEventListener('keydown', onGesture, true)
    window.addEventListener('online', onOnline)
    document.addEventListener('visibilitychange', onHide)
    sync.start()

    return () => {
      window.removeEventListener('mouseup', onGesture, true)
      window.removeEventListener('touchend', onGesture, true)
      window.removeEventListener('keydown', onGesture, true)
      window.removeEventListener('online', onOnline)
      document.removeEventListener('visibilitychange', onHide)
      removeListener()
      sync.stop()
      setProblem(null)
      setReadyKey('')
      setLoadedKey('')
    }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  // TRICKY: this is after the effects that read the settings again for the new revision, so the cards never open with the
  // old layout (which the grid would then save)
  useEffect(() => {
    setReadyKey(loadedKey)
  }, [revision, loadedKey])

  return { revision, isReady: !key || readyKey === key, problem }
}
