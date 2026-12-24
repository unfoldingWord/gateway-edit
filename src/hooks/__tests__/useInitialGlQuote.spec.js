/** @jest-environment jsdom */
import React from 'react'
import { render } from '@testing-library/react'
import useInitialGlQuote from '../useInitialGlQuote'

let value
let calls
function Harness({
  open, resetKey, itemGlQuote, aligned,
}) {
  value = useInitialGlQuote({
    open,
    resetKey,
    itemGlQuote,
    getAlignedGlQuote: () => {
      calls++
      return aligned
    },
  })
  return null
}
const el = props => React.createElement(Harness, props)

describe('useInitialGlQuote', () => {
  beforeEach(() => {
    calls = 0
  })

  it('uses the item\'s current GL Quote first', () => {
    render(el({ open: true, itemGlQuote: 'a servant', aligned: 'servant' }))
    expect(value).toEqual('a servant')
    expect(calls).toEqual(0)
  })

  it('else the literal-bible alignment, tried again until it is available', () => {
    const { rerender } = render(el({ open: true, itemGlQuote: '', aligned: '' }))
    expect(value).toEqual('')
    rerender(el({ open: true, itemGlQuote: '', aligned: 'of God' }))
    expect(value).toEqual('of God')
  })

  it('keeps the value worked out when the dialog was shown', () => {
    const { rerender } = render(el({ open: true, itemGlQuote: '', aligned: 'of God' }))
    rerender(el({ open: true, itemGlQuote: '', aligned: 'something else' }))
    expect(value).toEqual('of God')
  })

  it('is empty while closed, and worked out again when shown again or for another row', () => {
    const { rerender } = render(el({ open: false, itemGlQuote: 'x', aligned: 'y' }))
    expect(value).toEqual('')
    expect(calls).toEqual(0)
    rerender(el({ open: true, resetKey: 'a1', itemGlQuote: '', aligned: 'first' }))
    expect(value).toEqual('first')
    rerender(el({ open: true, resetKey: 'b2', itemGlQuote: 'second', aligned: 'first' }))
    expect(value).toEqual('second')
    rerender(el({ open: false, resetKey: 'b2', itemGlQuote: 'second', aligned: 'first' }))
    rerender(el({ open: true, resetKey: 'b2', itemGlQuote: '', aligned: 'third' }))
    expect(value).toEqual('third')
  })
})
