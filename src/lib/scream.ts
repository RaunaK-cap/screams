/** The rules of one scream: how the jar fills, when it bursts, what it scores. */

export type Scream = {
  /** Seconds since the jar started listening. */
  time: number
  /** Smoothed loudness, 0 to 1. */
  level: number
  /** The jar bursts at 1. */
  pressure: number
  peak: number
  /** Seconds of real noise, and the loudness summed over them. */
  voiced: number
  loudness: number
  /** Seconds since the last real noise. */
  quietFor: number
  /** Loudness of each letter in the drawn scream. */
  letters: number[]
}

export const NEW_SCREAM: Scream = {
  time: 0,
  level: 0,
  pressure: 0,
  peak: 0,
  voiced: 0,
  loudness: 0,
  quietFor: 0,
  letters: [],
}

export const TIME_LIMIT = 10
const VOICED = 0.06
/** A full-volume scream fills the jar in about this many seconds. */
const FILL_SECONDS = 2.8
const FULL_HOLD_SECONDS = 2.5
export const LETTER_SECONDS = 0.17
/** Enough noise to count as a scream. */
const REAL_PRESSURE = 0.03
/** The jar bursts early once a scream has clearly ended. */
const ENDED_AFTER = 1.1

export function stepScream(scream: Scream, dt: number, input: number): Scream {
  const speed = input > scream.level ? 18 : 6
  const level = scream.level + (input - scream.level) * (1 - Math.exp(-dt * speed))
  const voiced = level > VOICED
  const time = scream.time + dt
  const voicedTime = scream.voiced + (voiced ? dt : 0)

  // One letter per slice of noise, as tall as the loudest moment in it.
  let { letters } = scream
  if (voiced) {
    const index = Math.floor(voicedTime / LETTER_SECONDS)
    if (index >= letters.length) letters = [...letters, level]
    else if (level > letters[index]) letters = letters.with(index, level)
  }

  return {
    time,
    level,
    pressure: Math.min(1, scream.pressure + (voiced ? (level ** 1.3 * dt) / FILL_SECONDS : 0)),
    peak: Math.max(scream.peak, level),
    voiced: voicedTime,
    loudness: scream.loudness + (voiced ? level * dt : 0),
    quietFor: voiced ? 0 : scream.quietFor + dt,
    letters,
  }
}

/** `heard-nothing` means time ran out without a real noise. */
export function outcome(scream: Scream): 'burst' | 'heard-nothing' | null {
  const real = scream.pressure >= REAL_PRESSURE
  if (scream.pressure >= 1) return 'burst'
  if (real && scream.quietFor >= ENDED_AFTER) return 'burst'
  if (scream.time < TIME_LIMIT) return null
  return real ? 'burst' : 'heard-nothing'
}

export function scoreOf({ peak, voiced, loudness }: Scream): number {
  if (voiced === 0) return 0
  const hold = Math.min(1, voiced / FULL_HOLD_SECONDS)
  const score = peak * 50 + (loudness / voiced) * 30 + hold * 20
  // Smoothing keeps the level a hair under full, so the top is stretched to 100.
  return Math.min(100, Math.round(score * 1.05))
}

const RANKS: [from: number, name: string][] = [
  [95, 'Glass ceiling breaker'],
  [80, 'Banshee'],
  [60, 'Car alarm'],
  [40, 'Monday morning'],
  [20, 'Annoyed goose'],
  [0, 'Polite cough'],
]

export function rankOf(score: number, quiet: boolean): string {
  if (quiet) return 'Silent but violent'
  return RANKS.find(([from]) => score >= from)![1]
}

/**
 * Turns the microphone's volume (dB below its maximum) into 0 to 1, measured up
 * from the noise already in the room. Weak microphones top out early, so the
 * ceiling follows the room too.
 */
export function levelFromDb(db: number, room: number): number {
  const low = Math.max(room + 10, -50)
  const high = Math.max(low + 14, Math.min(-12, Math.max(-24, room + 46)))
  const linear = Math.min(1, Math.max(0, (db - low) / (high - low)))
  return linear ** 2
}

/** Quiet mode: every tap adds a kick that fades, so faster taps read as louder. */
export const TAP_KICK = 0.24
export const fadeTaps = (energy: number, dt: number) => energy * Math.exp(-dt * 2)
