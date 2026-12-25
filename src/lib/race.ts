/** The rules of a smashing race: every tap counts the same, first broken jar wins. */

export const TAPS_TO_BREAK = 45
/** Nobody has to tap for ever. After this, the fuller jar wins. */
export const RACE_SECONDS = 15
export const BROKEN = 100

/** How broken a jar is, as a score. Only a jar that burst reaches 100. */
export const brokenness = (pressure: number) =>
  pressure >= 1 ? BROKEN : Math.min(BROKEN - 1, Math.floor(pressure * BROKEN))

type Race = { taps: number; time: number; theirs: { score: number; time: number } | null }

/** Decides when your half of the race is over. `beaten` means they broke theirs first. */
export function raceOutcome({ taps, time, theirs }: Race): 'burst' | 'beaten' | 'time-up' | null {
  if (taps >= TAPS_TO_BREAK) return 'burst'
  // Their news can beat your clock by a moment, so you get exactly as long as they took.
  if (theirs?.score === BROKEN && time >= theirs.time) return 'beaten'
  if (time >= RACE_SECONDS) return 'time-up'
  return null
}
