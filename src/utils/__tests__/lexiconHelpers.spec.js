/// <reference types="jest" />
import '@testing-library/jest-dom'
//import { render, screen } from '@testing-library/react'

import { addBriefToLongGloss, getOriginalLanguageStr } from '../lexiconHelpers'
const GREEK = 'Greek'
const HEBREW = 'Hebrew'

describe('persistence.getOriginalLanguageStr', () => {
  it('isNT true should return Greek',() => {
    // when
    const isNT = true
    const expected = GREEK

    // then
    const results = getOriginalLanguageStr(isNT)

    expect(results).toEqual(expected)
  })

  it('isNT false should return Hebrew',() => {
    // when
    const isNT = false
    const expected = HEBREW

    // then
    const results = getOriginalLanguageStr(isNT)

    expect(results).toEqual(expected)
  })

  it('isNT falsy should return Hebrew',() => {
    // when
    const isNT = null
    const expected = HEBREW

    // then
    const results = getOriginalLanguageStr(isNT)

    expect(results).toEqual(expected)
  })
})

describe('lexiconHelpers.addBriefToLongGloss', () => {
  it('should put brief and a line break before long without changing the original', () => {
    const gloss = { brief: 'God', long: '(a) the one supreme being', lemma: 'θεός' }

    const results = addBriefToLongGloss(gloss)

    expect(results).toEqual({ ...gloss, long: 'God<br/>(a) the one supreme being' })
    expect(gloss.long).toEqual('(a) the one supreme being')
  })

  it('should not repeat the text when brief and long are the same', () => {
    const gloss = { brief: 'Not ready', long: 'Not ready' }

    expect(addBriefToLongGloss(gloss)).toEqual(gloss)
  })

  it.each([
    [{ long: 'long only' }],
    [{ brief: 'brief only' }],
    [{ brief: '', long: 'long only' }],
    [null],
    [undefined],
  ])('should return %j unchanged', (gloss) => {
    expect(addBriefToLongGloss(gloss)).toEqual(gloss)
  })
})
