import { getBibleRelations, getLiteralBibleId, parseRelation } from '../bibleRelations'

const ids = (relations, languageId) => getBibleRelations(relations, languageId).map(({ resourceId }) => resourceId)
const ORIGINALS = ['hbo/uhb?v=2.1.30', 'el-x-koine/ugnt?v=0.34']

describe('parseRelation', () => {
  it.each([
    ['en/ult', 'en', 'ult'],
    [' en/ult?v=41 ', 'en', 'ult'],
    ['es-419/glt', 'es-419', 'glt'],
    ['', '', ''],
    [null, '', ''],
  ])('parses %s', (relation, languageId, resourceId) => {
    expect(parseRelation(relation)).toEqual({ languageId, resourceId })
  })
})

describe('getBibleRelations', () => {
  // relations from manifests on git.door43.org
  it.each([
    ['BSOJ/ar_tn', 'ar', ['ar/avd', 'ar/nav', 'ar/arst', 'ar/ta', 'ar/tq', 'ar/tw', ...ORIGINALS], ['avd', 'nav']],
    ['unfoldingWord/en_tn', 'en', ['en/ult', 'en/ust', 'en/ta', 'en/tq', 'en/tw', ...ORIGINALS], ['ult', 'ust']],
    ['Door43-Catalog/en_tn', 'en', ['en/ult?v=41', 'en/ust?v=40', ...ORIGINALS, 'en/ta?v=33', 'en/tq?v=38', 'en/tw?v=36'], ['ult', 'ust']],
    ['es-419_lab/es-419_tn', 'es-419', ['es-419/gst', 'es-419/glt', 'es-419/tq', 'es-419/twl', 'es-419/obs', 'es-419/obs-tn'], ['glt', 'gst']],
    ['MVHS/fr_tn', 'fr', ['fr/gst', 'fr/ult', ...ORIGINALS], ['ult', 'gst']],
    ['Sample_Org/hi_tn', 'hi', ['hi/glt', 'hi/irv', 'hi/gst', 'hi/iev', 'hi/udb', 'hi/ulb', 'hi/ta'], ['glt', 'gst']],
    ['uW_test_001/fa_tn', 'fa', ['fa/opv?v=1', 'fa/tw?v=0.1', 'en/ult?v=41', 'en/ust?v=40'], ['opv', 'gst']],
    ['test_org3/en_tn', 'en', ['en/ult', ...ORIGINALS], ['ult', 'ust']],
    ['es-419_gl/es_tn', 'es', ['en/ult', ...ORIGINALS], []],
  ])('finds the Bibles for %s', (_repo, languageId, relations, expected) => {
    expect(ids(relations, languageId)).toEqual(expected)
  })

  it('uses the default literal Bible when only a simplified one is listed', () => {
    expect(ids(['fr/gst'], 'fr')).toEqual(['glt', 'gst'])
  })

  it.each([[undefined], [null], [[]], ['en/ult']])('returns no Bibles for %p', relations => {
    expect(getBibleRelations(relations, 'en')).toEqual([])
  })
})

describe('getLiteralBibleId', () => {
  const arabic = getBibleRelations(['ar/avd', 'ar/nav'], 'ar')

  it('uses the relation, or the default if none for the language', () => {
    expect(getLiteralBibleId(arabic, 'ar')).toEqual('avd')
    expect(getLiteralBibleId(arabic, 'hi')).toEqual('glt')
    expect(getLiteralBibleId(arabic, 'en')).toEqual('ult')
    expect(getLiteralBibleId([], 'ar')).toEqual('glt')
  })
})
