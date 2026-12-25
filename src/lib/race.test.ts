import { expect, test } from 'bun:test'
import { Opponent } from './duel'
import { verdict } from './protocol'
import { brokenness, raceOutcome, TAPS_TO_BREAK } from './race'

test('a jar breaks on its last tap, not before', () => {
  expect(raceOutcome({ taps: TAPS_TO_BREAK - 1, time: 5, theirs: null })).toBeNull()
  expect(raceOutcome({ taps: TAPS_TO_BREAK, time: 5, theirs: null })).toBe('burst')
  expect(brokenness((TAPS_TO_BREAK - 0.01) / TAPS_TO_BREAK)).toBe(99)
  expect(brokenness(1)).toBe(100)
})

test('you are beaten only once you have had as long as they did', () => {
  const theirs = { score: 100, time: 4.2 }
  expect(raceOutcome({ taps: 40, time: 4.1, theirs })).toBeNull()
  expect(raceOutcome({ taps: 40, time: 4.2, theirs })).toBe('beaten')
  expect(raceOutcome({ taps: TAPS_TO_BREAK, time: 4.1, theirs })).toBe('burst')
  expect(raceOutcome({ taps: 40, time: 9, theirs: { score: 70, time: 15 } })).toBeNull()
  expect(raceOutcome({ taps: 3, time: 15, theirs: null })).toBe('time-up')
})

test('both sides agree on who won, even by a hair', () => {
  const a = { score: 100, time: 4.201, letters: [] }
  const b = { score: 100, time: 4.203, letters: [] }
  expect(verdict(a, b)).toBe('win')
  expect(verdict(b, a)).toBe('lose')
  expect(verdict({ ...a, score: 80 }, { ...b, score: 60 })).toBe('win')
})

test('a saved race fills steadily and breaks on time', () => {
  const saved = { score: 100, time: 4, letters: [0.8, 0.8, 0.8] }
  const opponent = new Opponent(saved, 'smash')
  for (let i = 0; i < 20; i++) expect(opponent.step(0.1)).toBe(false)
  expect(opponent.pressure).toBeCloseTo(0.5)
  let burstAt = 2
  while (!opponent.step(0.1)) burstAt += 0.1
  expect(burstAt).toBeCloseTo(3.9)
  expect(opponent.finish).toEqual(saved)
})

test('a saved race stops where it was when you win', () => {
  const opponent = new Opponent({ score: 100, time: 4, letters: [0.8] }, 'smash')
  for (let i = 0; i < 20; i++) opponent.step(0.1)
  opponent.stop()
  expect(opponent.finish).toMatchObject({ score: 50, time: 2 })
})
