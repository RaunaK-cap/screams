import { drawLetters, FONT } from './letters'
import type { Theme } from './themes'

export type Result = {
  score: number
  rank: string
  target: string
  quiet: boolean
  letters: number[]
}

const WIDTH = 1080
const HEIGHT = 1350
const MARGIN = 72
const CREAM = '#fffaf0'

/** Draws the picture people share. It is made on the device and stays there. */
export function drawCard(result: Result, theme: Theme, blast: HTMLCanvasElement | null) {
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const context = canvas.getContext('2d')!

  const backdrop = context.createRadialGradient(WIDTH / 2, 520, 60, WIDTH / 2, 600, 1000)
  backdrop.addColorStop(0, theme.light)
  backdrop.addColorStop(0.5, theme.jam)
  backdrop.addColorStop(1, theme.deep)
  context.fillStyle = backdrop
  context.fillRect(0, 0, WIDTH, HEIGHT)

  context.fillStyle = theme.shout
  drawLetters(context, result.letters, result.quiet, { x: 24, y: 130, width: WIDTH - 48, height: 780 })

  if (blast) {
    // Fill the top of the card with the middle of the blast.
    const scale = Math.max(WIDTH / blast.width, 1000 / blast.height)
    const width = blast.width * scale
    const height = blast.height * scale
    context.drawImage(blast, (WIDTH - width) / 2, 520 - height / 2, width, height)
  }

  const shade = context.createLinearGradient(0, 700, 0, HEIGHT)
  shade.addColorStop(0, `${theme.deep}00`)
  shade.addColorStop(0.4, theme.deep)
  context.fillStyle = shade
  context.fillRect(0, 700, WIDTH, HEIGHT - 700)

  context.fillStyle = CREAM
  context.textBaseline = 'alphabetic'
  context.font = `800 40px ${FONT}`
  context.fillText('Scream Jar', MARGIN, 104)

  const score = String(result.score)
  context.font = `900 210px ${FONT}`
  const scoreWidth = context.measureText(score).width
  context.fillStyle = theme.lid
  context.fillText(score, MARGIN - 8, 1096)
  context.fillStyle = CREAM
  context.font = `700 40px ${FONT}`
  context.fillText('scream power', MARGIN + scoreWidth + 12, 1096)

  let size = 84
  do context.font = `900 ${size--}px ${FONT}`
  while (context.measureText(result.rank).width > WIDTH - MARGIN * 2)
  context.fillText(result.rank, MARGIN, 1182)
  if (result.target) {
    size = 40
    do context.font = `600 ${size--}px ${FONT}`
    while (context.measureText(`at ${result.target}`).width > WIDTH - MARGIN * 2)
    context.fillText(`at ${result.target}`, MARGIN, 1236)
  }
  context.fillStyle = theme.lid
  context.font = `700 34px ${FONT}`
  context.fillText(window.location.host, MARGIN, 1302)
  return canvas
}

export const toFile = (canvas: HTMLCanvasElement) =>
  new Promise<File | null>((resolve) => {
    canvas.toBlob((blob) => resolve(blob && new File([blob], 'scream-jar.png', { type: 'image/png' })), 'image/png')
  })

export function shareText({ score, rank, target, quiet }: Result) {
  const at = target ? ` at ${target}` : ''
  return quiet
    ? `I silently smashed a jar${at}. Scream power ${score}.`
    : `I screamed${at} until a jar exploded. Scream power ${score}: ${rank}.`
}

/** Phones get their share sheet. Laptops save the picture and open a post on X. */
export async function share(result: Result, picture: File | null) {
  const text = shareText(result)
  const url = window.location.origin
  const phone = window.matchMedia('(pointer: coarse)').matches
  if (phone && navigator.share) {
    const files = picture ? [picture] : []
    const withPicture = files.length > 0 && navigator.canShare?.({ files })
    try {
      await navigator.share(withPicture ? { files, text: `${text} ${url}` } : { text, url })
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) throw error
    }
    return
  }
  const post = new URL('https://x.com/intent/post')
  post.searchParams.set('text', text)
  post.searchParams.set('url', url)
  if (picture) {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(picture)
    link.download = picture.name
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
  }
  window.open(post, '_blank', 'noopener')
}
