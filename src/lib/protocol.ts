/** What the page and the matchmaking server say to each other, as JSON. */

/** Scream: the louder one wins. Smash: the first to tap their jar to pieces wins. */
export type Game = 'scream' | 'smash'

/** One finished turn. This, plus the country, is all that ever leaves the device. */
export type Finish = {
  /** Scream power, or in a smash how broken the jar got. 100 is the most in both. */
  score: number
  /** Seconds until the jar burst. Settles equal scores. */
  time: number
  /** Loudness of each letter, 0 to 1. */
  letters: number[]
}

export type ToServer =
  | { type: 'find'; game: Game }
  | { type: 'saved' }
  | { type: 'level'; level: number; pressure: number }
  | ({ type: 'finish' } & Finish)
  | { type: 'rematch' }
  | { type: 'ping' }

export type ToPage =
  /** Nobody is free yet. `saved` says whether there is an earlier turn to face. */
  | { type: 'waiting'; saved: boolean }
  | {
      type: 'matched'
      /** Two-letter country codes, or null when unknown. */
      you: string | null
      them: string | null
      /** Milliseconds until both scream. */
      startIn: number
      /** Set when the opponent is an earlier turn and not a live person. */
      saved: Finish | null
    }
  | { type: 'level'; level: number; pressure: number }
  | ({ type: 'finish' } & Finish)
  | { type: 'rematch' }
  | { type: 'left' }

export const COUNTDOWN_MS = 6000
export const PING_MS = 15_000

const unit = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0

const MOST_LETTERS = 80

/** Reads a message from a player. Everything is checked: anyone can send anything. */
export function parseToServer(raw: unknown): ToServer | null {
  if (typeof raw !== 'string' || raw.length > 2000) return null
  let message: Record<string, unknown>
  try {
    message = JSON.parse(raw)
  } catch {
    return null
  }
  switch (message?.type) {
    case 'find':
      if (message.game !== 'scream' && message.game !== 'smash') return null
      return { type: 'find', game: message.game }
    case 'saved':
    case 'rematch':
    case 'ping':
      return { type: message.type }
    case 'level':
      return { type: 'level', level: unit(message.level), pressure: unit(message.pressure) }
    case 'finish':
      if (!Array.isArray(message.letters)) return null
      return {
        type: 'finish',
        score: Math.round(unit(Number(message.score) / 100) * 100),
        time: unit(Number(message.time) / 20) * 20,
        letters: message.letters.slice(0, MOST_LETTERS).map(unit),
      }
    default:
      return null
  }
}

/** Higher score wins. On equal scores, the jar that burst first does. */
export function verdict(mine: Finish, theirs: Finish): 'win' | 'lose' | 'draw' {
  if (mine.score !== theirs.score) return mine.score > theirs.score ? 'win' : 'lose'
  if (Math.abs(mine.time - theirs.time) < 0.001) return 'draw'
  return mine.time < theirs.time ? 'win' : 'lose'
}
