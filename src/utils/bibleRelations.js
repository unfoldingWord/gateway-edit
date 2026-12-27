// finds the gateway language's literal and simplified Bibles from the relations in the tN manifest

const LITERAL_IDS = ['ult', 'glt']
const SIMPLIFIED_IDS = ['ust', 'gst']
// resources that are not Bibles
const NOT_BIBLES = ['ta', 'tn', 'tq', 'tw', 'twl', 'sn', 'sq', 'obs']

/**
 * Parses a manifest relation such as "en/ult" or "en/ult?v=41" into its components.
 * @param {string} relation
 * @return {{languageId: string, resourceId: string}}
 */
export function parseRelation(relation) {
  const [path] = String(relation ?? '').trim().split('?') // remove version
  const [languageId = '', resourceId = ''] = path.split('/')
  return { languageId, resourceId: resourceId.toLowerCase() }
}

/**
 * the literal Bible used when there is no relation for it
 * @param {string} languageId
 * @return {string}
 */
function getDefaultLiteralId(languageId) {
  return languageId === 'en' ? 'ult' : 'glt'
}

function isBible(resourceId) {
  return !!resourceId && !NOT_BIBLES.includes(resourceId) && !resourceId.startsWith('obs-')
}

/**
 * Finds the literal and simplified Bibles listed in the tN manifest. The usual IDs (ULT/GLT and UST/GST) are
 * used wherever they are in the list, since the order varies. Otherwise Bibles are used in the order listed.
 * @param {string[]|null|undefined} relations - from manifest dublin_core.relation
 * @param {string} languageId - current gateway language, Bibles in other languages are ignored
 * @return {Array<{languageId: string, resourceId: string}>} [literal, simplified] as single-scripture-rcl
 *    expects, or empty if no Bibles are listed
 */
export function getBibleRelations(relations, languageId) {
  const bibleIds = (Array.isArray(relations) ? relations : [])
    .map(parseRelation)
    .filter(relation => relation.languageId === languageId && isBible(relation.resourceId))
    .map(relation => relation.resourceId)

  if (!bibleIds.length) {
    return []
  }

  const others = bibleIds.filter(id => !LITERAL_IDS.includes(id) && !SIMPLIFIED_IDS.includes(id))
  const literalId = bibleIds.find(id => LITERAL_IDS.includes(id)) || others.shift() || getDefaultLiteralId(languageId)
  const simplifiedId = bibleIds.find(id => SIMPLIFIED_IDS.includes(id)) || others.shift() ||
    (languageId === 'en' ? 'ust' : 'gst')

  return [literalId, simplifiedId].map(resourceId => ({ languageId, resourceId }))
}

/**
 * gets the ID of the literal Bible for the gateway language
 * @param {Array<{languageId: string, resourceId: string}>} bibleRelations - from getBibleRelations()
 * @param {string} languageId
 * @return {string}
 */
export function getLiteralBibleId(bibleRelations, languageId) {
  const literal = bibleRelations?.[0]
  return (literal?.languageId === languageId && literal?.resourceId) || getDefaultLiteralId(languageId)
}
