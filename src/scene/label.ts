import { CanvasTexture, LinearFilter } from 'three'
import type { Theme } from '../lib/themes'
import { FONT } from '../lib/letters'

const WIDTH = 1024
const HEIGHT = 560
const PAPER = '#fffaf0'

/** The paper label, with whatever is being screamed at. */
export function drawLabel(canvas: HTMLCanvasElement, words: string, theme: Theme) {
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const context = canvas.getContext('2d')!
  context.beginPath()
  context.roundRect(6, 6, WIDTH - 12, HEIGHT - 12, 46)
  context.fillStyle = PAPER
  context.fill()
  context.fillStyle = theme.jam
  context.beginPath()
  context.roundRect(6, HEIGHT - 122, WIDTH - 12, 116, [0, 0, 46, 46])
  context.fill()

  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillStyle = PAPER
  context.font = `700 50px ${FONT}`
  context.fillText('Net weight: too much', WIDTH / 2, HEIGHT - 62)

  context.fillStyle = theme.deep
  const { lines, size } = fit(context, words || 'Everything')
  context.font = `900 ${size}px ${FONT}`
  lines.forEach((line, i) => {
    const y = (HEIGHT - 112) / 2 + (i - (lines.length - 1) / 2) * size * 1.02
    context.fillText(line, WIDTH / 2, y + size * 0.04)
  })
}

/** The biggest size at which the words fit on one, two or three lines. */
function fit(context: CanvasRenderingContext2D, words: string) {
  const width = WIDTH - 120
  const height = HEIGHT - 170
  for (let size = 230; size > 40; size -= 6) {
    context.font = `900 ${size}px ${FONT}`
    const lines: string[] = []
    for (const word of words.split(/\s+/)) {
      const joined = lines.length ? `${lines.at(-1)} ${word}` : word
      if (lines.length && context.measureText(joined).width <= width) lines[lines.length - 1] = joined
      else lines.push(word)
    }
    const fits = lines.every((line) => context.measureText(line).width <= width)
    if (fits && lines.length * size * 1.02 <= height) return { lines, size }
  }
  return { lines: [words], size: 40 }
}

export function createLabelTexture() {
  const texture = new CanvasTexture(document.createElement('canvas'))
  texture.minFilter = LinearFilter
  texture.generateMipmaps = false
  texture.anisotropy = 4
  return texture
}
