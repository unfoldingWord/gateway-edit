/** @jest-environment jsdom */
import React, { useState } from 'react'
import { act, render } from '@testing-library/react'
import usePrefillGlQuote from '../usePrefillGlQuote'

let api
function Harness({ open, resetKey, candidate }) {
  const [glQuote, setGlQuote] = useState('')
  const onUserChange = usePrefillGlQuote({
    open, resetKey, glQuote, setGlQuote, getCandidate: () => candidate,
  })
  api = { glQuote, setGlQuote, onUserChange }
  return null
}
const el = props => React.createElement(Harness, props)

describe('usePrefillGlQuote', () => {
  it('fills in the GL Quote when the dialog opens', () => {
    render(el({ open: true, candidate: 'a servant' }))
    expect(api.glQuote).toEqual('a servant')
  })

  it('keeps trying until the candidate is available (literal bible still loading)', () => {
    const { rerender } = render(el({ open: true, candidate: '' }))
    expect(api.glQuote).toEqual('')
    rerender(el({ open: true, candidate: 'of God' }))
    expect(api.glQuote).toEqual('of God')
  })

  it('does not overwrite what the user typed or cleared', () => {
    const { rerender } = render(el({ open: true, candidate: '' }))
    act(() => api.onUserChange('my words'))
    rerender(el({ open: true, candidate: 'of God' }))
    expect(api.glQuote).toEqual('my words')
    act(() => api.onUserChange(''))
    rerender(el({ open: true, candidate: 'something else' }))
    expect(api.glQuote).toEqual('')
  })

  it('does nothing while closed, and fills in again after reopening or for another row', () => {
    const { rerender } = render(el({ open: false, candidate: 'x' }))
    expect(api.glQuote).toEqual('')
    rerender(el({ open: true, resetKey: 'a1', candidate: 'first' }))
    expect(api.glQuote).toEqual('first')
    act(() => api.setGlQuote('')) // e.g. the dialog clears it for the next row
    rerender(el({ open: true, resetKey: 'b2', candidate: 'second' }))
    expect(api.glQuote).toEqual('second')
    rerender(el({ open: false, resetKey: 'b2', candidate: 'second' }))
    act(() => api.setGlQuote(''))
    rerender(el({ open: true, resetKey: 'b2', candidate: 'third' }))
    expect(api.glQuote).toEqual('third')
  })
})
