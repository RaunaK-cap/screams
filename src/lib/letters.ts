export const FONT = '"Anybody Variable", "Arial Black", sans-serif'

/** Narrow boxes hold fewer letters, or each one becomes a sliver. */
const LETTERS_PER_ASPECT = 20
const FEWEST_WHEN_FULL = 11
/** Fewer letters than this would each be absurdly wide. */
const FEWEST = 9
const SHORTEST = 0.07

type Box = { x: number; y: number; width: number; height: number }

function merge(loudness: number[], most: number): number[] {
  const size = Math.ceil(loudness.length / most)
  if (size <= 1) return loudness
  return Array.from({ length: Math.ceil(loudness.length / size) }, (_, i) =>
    Math.max(...loudness.slice(i * size, (i + 1) * size)),
  )
}

/**
 * Spells a scream out: AAAAAH, each letter as tall as that moment was loud.
 * Quiet mode mumbles instead: MMMMPH.
 */
export function drawLetters(
  context: CanvasRenderingContext2D,
  heard: number[],
  quiet: boolean,
  { x, y, width, height }: Box,
) {
  if (heard.length === 0) return
  const most = Math.max(FEWEST_WHEN_FULL, Math.round((width / height) * LETTERS_PER_ASPECT))
  const loudness = merge(heard, most)
  const ending = quiet ? 'PH' : 'H'
  const last = loudness[loudness.length - 1]
  const heights = [...loudness, ...Array.from(ending, (_, i) => last * (0.8 - i * 0.2))]
  const text = (quiet ? 'M' : 'A').repeat(loudness.length) + ending
  const step = width / Math.max(FEWEST, heights.length)
  const left = x + (width - step * heights.length) / 2

  context.save()
  context.font = `900 100px ${FONT}`
  context.textAlign = 'left'
  context.textBaseline = 'alphabetic'
  heights.forEach((loud, i) => {
    const letter = text[i]
    const ink = context.measureText(letter)
    const inkWidth = ink.actualBoundingBoxLeft + ink.actualBoundingBoxRight
    const inkHeight = ink.actualBoundingBoxAscent + ink.actualBoundingBoxDescent
    const tall = height * Math.max(SHORTEST, loud)
    context.save()
    context.translate(left + i * step, y + height / 2 + tall / 2)
    context.scale((step * 0.94) / inkWidth, tall / inkHeight)
    context.fillText(letter, ink.actualBoundingBoxLeft, -ink.actualBoundingBoxDescent)
    context.restore()
  })
  context.restore()
}
