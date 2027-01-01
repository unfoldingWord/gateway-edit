import { fitBox, getDefaultBox } from '../floatingBox'

const windowSize = { width: 1400, height: 900 }
const box = { x: 100, y: 50, width: 480, height: 520 }

describe('fitBox', () => {
  it('leaves a box that fits', () => {
    expect(fitBox(box, windowSize)).toEqual(box)
    expect(fitBox(getDefaultBox(windowSize), windowSize)).toEqual(getDefaultBox(windowSize))
  })

  it('moves a box that is outside', () => {
    expect(fitBox({ ...box, x: 1300, y: 850 }, windowSize)).toEqual({ ...box, x: 920, y: 380 })
    expect(fitBox({ ...box, x: -20, y: -20 }, windowSize)).toEqual({ ...box, x: 0, y: 0 })
  })

  it('makes it smaller if the window is', () => {
    const small = { width: 360, height: 400 }
    expect(fitBox(box, small)).toEqual({ x: 0, y: 0, ...small })
    expect(fitBox(getDefaultBox(small), small)).toEqual({ x: 0, y: 0, ...small })
  })

  it('has a minimum size', () => {
    expect(fitBox({ ...box, width: 10, height: 10 }, windowSize)).toMatchObject({ width: 280, height: 200 })
  })
})
