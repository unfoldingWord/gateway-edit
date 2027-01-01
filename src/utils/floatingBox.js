/**
 * Size and position of a floating card, in pixels: { x, y, width, height }
 */
export const MIN_WIDTH = 280
export const MIN_HEIGHT = 200
const DEFAULT_WIDTH = 480
const DEFAULT_HEIGHT = 520
const MARGIN = 24

const clamp = (value, min, max) => Math.max(min, Math.min(value, max))

/** the box for a card that was never moved: at the right of the window */
export const getDefaultBox = ({ width, height }) => ({
  x: width - DEFAULT_WIDTH - MARGIN,
  y: height - DEFAULT_HEIGHT - MARGIN,
  width: DEFAULT_WIDTH,
  height: DEFAULT_HEIGHT,
})

/**
 * makes a box fit in the window, moving it before making it smaller
 * @param {object} box
 * @param {{ width: number, height: number }} windowSize
 */
export function fitBox(box, windowSize) {
  const width = Math.min(Math.max(box.width, MIN_WIDTH), windowSize.width)
  const height = Math.min(Math.max(box.height, MIN_HEIGHT), windowSize.height)
  return {
    x: clamp(box.x, 0, windowSize.width - width),
    y: clamp(box.y, 0, windowSize.height - height),
    width,
    height,
  }
}
