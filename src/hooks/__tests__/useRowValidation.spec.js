/** @jest-environment jsdom */
import React from 'react'
import { act, render } from '@testing-library/react'
import useRowValidation from '../useRowValidation.jsx'
import { checkArticleExists } from '../../utils/twLinkHelpers'

jest.mock('../../utils/twLinkHelpers', () => ({
  ...jest.requireActual('../../utils/twLinkHelpers'),
  checkArticleExists: jest.fn(),
}))

const articleConfig = {
  server: 'https://dcs', owner: 'org', languageId: 'en', ref: 'master',
}
const origVerseObjects = [{ type: 'word', text: 'Θεοῦ' }]
const row = {
  Reference: '1:1', ID: 'abcd', Tags: 'keyterm', OrigWords: 'Θεοῦ', Occurrence: '1', TWLink: 'rc://*/tw/dict/bible/kt/god',
}
let problems

function Harness({ rows }) {
  problems = useRowValidation({
    rows: rows && [...rows], // a new array each time, as in ResourceCard
    resourceId: 'twl',
    tsvs: { 1: { 1: rows || [] } },
    chapter: '1',
    verse: '1',
    origVerseObjects,
    articleConfig,
  })
  return null
}

const show = async (rows, rerender = render) => {
  let result
  await act(async () => { // eslint-disable-line require-await
    result = rerender(React.createElement(Harness, { rows }))
  })
  return result
}
const keys = () => problems.map(list => list.map(({ key }) => key))

describe('useRowValidation', () => {
  beforeEach(() => checkArticleExists.mockReset())

  it('reports only articles known to be missing', async () => {
    checkArticleExists.mockResolvedValue(true)
    await show([row])
    expect(keys()).toEqual([[]])

    checkArticleExists.mockResolvedValue(null) // the lookup failed
    await show([row])
    expect(keys()).toEqual([[]])

    checkArticleExists.mockResolvedValue(false)
    await show([row])
    expect(keys()).toEqual([['check.twlink_missing_ref']])
  })

  it('keeps problems with their row, and follows edits', async () => {
    checkArticleExists.mockResolvedValue(true)
    const other = { ...row, ID: 'othr', OrigWords: 'Κυρίου' }
    const { rerender } = await show([row, other])
    expect(keys()).toEqual([[], ['check.quote_not_in_verse']])
    await show([row, { ...other, OrigWords: 'Θεοῦ' }], rerender)
    expect(keys()).toEqual([[], []])
  })

  it('has nothing to report without rows', async () => {
    await show(null)
    expect(problems).toEqual([])
    expect(checkArticleExists).not.toHaveBeenCalled()
  })
})
