import { expect, test } from 'bun:test'
import { fadeTaps, levelFromDb, NEW_SCREAM, outcome, rankOf, scoreOf, stepScream, TAP_KICK } from './scream'
import { pickTheme, THEMES } from './themes'

const FRAME = 1 / 60

function run(levelAt: (time: number) => number) {
  let scream = NEW_SCREAM
  while (!outcome(scream)) scream = stepScream(scream, FRAME, levelAt(scream.time))
  return { scream, result: outcome(scream), score: scoreOf(scream) }
}

test('a full scream bursts the jar in about three seconds and scores 100', () => {
  const { scream, result, score } = run(() => 1)
  expect(result).toBe('burst')
  expect(scream.time).toBeGreaterThan(2.5)
  expect(scream.time).toBeLessThan(3.5)
  expect(score).toBe(100)
})

test('silence is not a scream', () => {
  expect(run(() => 0).result).toBe('heard-nothing')
})

test('louder screams score higher', () => {
  const scores = [0.15, 0.4, 0.7, 1].map((level) => run(() => level).score)
  expect(scores).toEqual([...scores].sort((a, b) => a - b))
  expect(new Set(scores).size).toBe(4)
})

test('a short shout bursts soon after it ends', () => {
  const { scream, result, score } = run((time) => (time < 0.8 ? 0.8 : 0))
  expect(result).toBe('burst')
  expect(scream.time).toBeLessThan(3)
  expect(score).toBeLessThan(90)
})

test('letters follow the loudness', () => {
  const { scream } = run((time) => (time < 1 ? 0.3 : 0.9))
  expect(scream.letters.length).toBeGreaterThan(10)
  expect(scream.letters.at(-1)!).toBeGreaterThan(scream.letters[1])
})

test('the same scream works on strong and weak microphones', () => {
  expect(levelFromDb(-10, -60)).toBe(1)
  expect(levelFromDb(-24, -75)).toBeGreaterThan(0.6)
  expect(levelFromDb(-60, -60)).toBe(0)
  // Talking should not look like screaming.
  expect(levelFromDb(-32, -60)).toBeLessThan(0.4)
  // A noisy room still has headroom.
  expect(levelFromDb(-30, -32)).toBe(0)
  expect(levelFromDb(-6, -32)).toBe(1)
})

test('mashing can burst the jar', () => {
  let energy = 0
  let next = 0
  const { scream, result } = run((time) => {
    energy = fadeTaps(energy, FRAME)
    if (time >= next) {
      energy += TAP_KICK
      next += 1 / 7
    }
    return Math.min(1, energy)
  })
  expect(result).toBe('burst')
  expect(scream.pressure).toBe(1)
})

test('ranks cover every score', () => {
  expect(rankOf(0, false)).toBe('Polite cough')
  expect(rankOf(100, false)).toBe('Glass ceiling breaker')
  expect(rankOf(50, true)).toBe('Silent but violent')
})

test('a refresh always changes the theme', () => {
  for (const { name } of THEMES) {
    for (let i = 0; i < 10; i++) expect(pickTheme(name, () => i / 10).name).not.toBe(name)
  }
})
