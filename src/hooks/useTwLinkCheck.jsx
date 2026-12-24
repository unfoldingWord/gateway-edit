import { useEffect, useState } from 'react'
import { checkTwArticleExists, parseTwLink } from '@utils/twLinkHelpers'

const CHECK_DELAY = 400 // ms after the last change, so we don't look up every keystroke

/**
 * Check a TWLink while it is being edited: its format first, then (after a short
 * delay) whether the tW article it points to exists.
 * @param {string} twLink
 * @param {object} config - where the tW articles are
 * @param {string} config.server - DCS server URL
 * @param {string} config.owner - owner of the tW repo
 * @param {string} config.languageId - used when the link's language is `*`
 * @param {string} [config.ref] - branch or tag of the tW repo
 * @param {string} [config.token] - DCS token, for private repos
 * @param {boolean} [enabled=true]
 * @return {{ status: 'empty'|'invalid'|'checking'|'found'|'missing'|'unknown', messages?: object[] }}
 *   messages are { key, params } for translate(); see CheckMessage in twLinkHelpers
 */
export default function useTwLinkCheck(twLink, config = {}, enabled = true) {
  const {
    server, owner, languageId, ref, token,
  } = config
  const parsed = parseTwLink(twLink)
  const linkLanguageId = (parsed.languageId && parsed.languageId !== '*') ? parsed.languageId : languageId
  const repo = linkLanguageId ? `${owner}/${linkLanguageId}_tw` : ''
  const [lookup, setLookup] = useState({ key: null, status: null })
  const key = (enabled && parsed.status === 'valid' && server && owner && linkLanguageId)
    ? `${server}|${repo}|${ref}|${parsed.path}`
    : null

  useEffect(() => {
    if (!key) {
      return undefined
    }

    let cancelled = false
    const timer = setTimeout(() => {
      checkTwArticleExists({
        server, owner, languageId: linkLanguageId, path: parsed.path, ref, token,
      }).then(exists => {
        if (!cancelled) {
          setLookup({ key, status: exists === null ? 'unknown' : (exists ? 'found' : 'missing') })
        }
      })
    }, CHECK_DELAY)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!enabled || parsed.status === 'empty') {
    return { status: 'empty' }
  }

  if (parsed.status === 'invalid') {
    return parsed
  }

  if (!key) {
    return { status: 'unknown' }
  }

  if (lookup.key !== key) {
    return { status: 'checking' }
  }

  if (lookup.status === 'missing') {
    return {
      status: 'missing',
      messages: [{
        key: ref ? 'check.twlink_missing_ref' : 'check.twlink_missing',
        params: {
          article: `${parsed.category}/${parsed.article}`, repo, ref,
        },
      }],
    }
  }

  if (lookup.status === 'unknown') {
    return { status: 'unknown', messages: [{ key: 'check.twlink_unknown', params: { repo } }] }
  }

  return { status: lookup.status }
}
