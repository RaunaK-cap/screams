import { expect, test } from 'bun:test'
import { parseToServer, type ToPage, verdict } from '../src/lib/protocol'
import { Lobby, Player, type SavedScream } from './lobby'

function setup(saved: SavedScream[] = []) {
  let now = 1_000_000
  let stored = saved
  const lobby = new Lobby(saved, (next) => (stored = next), () => now)
  const join = (country: string) => {
    const inbox: ToPage[] = []
    const player = new Player(country, (message) => inbox.push(message))
    return { player, inbox, types: () => inbox.map(({ type }) => type) }
  }
  return { lobby, join, stored: () => stored, wait: (ms: number) => (now += ms) }
}

const FINISH = { type: 'finish', score: 80, time: 4, letters: [0.5, 0.9] } as const

test('two strangers are matched and only see each other’s country', () => {
  const { lobby, join } = setup()
  const [a, b] = [join('IN'), join('JP')]
  lobby.receive(a.player, { type: 'find', game: 'scream' })
  expect(a.inbox).toEqual([{ type: 'waiting', saved: false }])
  lobby.receive(b.player, { type: 'find', game: 'scream' })
  expect(a.inbox[1]).toEqual({ type: 'matched', you: 'IN', them: 'JP', startIn: 6000, saved: null })
  expect(b.inbox[0]).toMatchObject({ you: 'JP', them: 'IN', startIn: 6000 })
})

test('a third player waits for a fourth', () => {
  const { lobby, join } = setup()
  const players = ['IN', 'JP', 'BR', 'FR'].map(join)
  for (const { player } of players.slice(0, 3)) lobby.receive(player, { type: 'find', game: 'scream' })
  expect(players[2].types()).toEqual(['waiting'])
  lobby.receive(players[3].player, { type: 'find', game: 'scream' })
  expect(players[2].inbox[1]).toMatchObject({ type: 'matched', them: 'FR' })
})

test('loudness and results cross over, but only during a match', () => {
  const { lobby, join } = setup()
  const [a, b] = [join('IN'), join('JP')]
  const level = { type: 'level', level: 0.5, pressure: 0.2 } as const
  lobby.receive(a.player, level)
  lobby.receive(a.player, { type: 'find', game: 'scream' })
  lobby.receive(b.player, { type: 'find', game: 'scream' })
  lobby.receive(a.player, level)
  lobby.receive(a.player, FINISH)
  lobby.receive(a.player, FINISH)
  lobby.receive(a.player, level)
  expect(b.types()).toEqual(['matched', 'level', 'finish'])
})

test('a rematch needs both players', () => {
  const { lobby, join } = setup()
  const [a, b] = [join('IN'), join('JP')]
  for (const { player } of [a, b]) lobby.receive(player, { type: 'find', game: 'scream' })
  for (const { player } of [a, b]) lobby.receive(player, FINISH)
  lobby.receive(a.player, { type: 'rematch' })
  expect(b.types().at(-1)).toBe('rematch')
  lobby.receive(b.player, { type: 'rematch' })
  expect(a.types().at(-1)).toBe('matched')
  expect(b.types().at(-1)).toBe('matched')
})

test('leaving tells the other player, and finding again does too', () => {
  const { lobby, join } = setup()
  const [a, b, c] = [join('IN'), join('JP'), join('BR')]
  for (const { player } of [a, b]) lobby.receive(player, { type: 'find', game: 'scream' })
  lobby.leave(a.player)
  expect(b.types().at(-1)).toBe('left')
  lobby.receive(b.player, { type: 'rematch' })
  expect(b.types().at(-1)).toBe('left')
  lobby.receive(b.player, { type: 'find', game: 'scream' })
  lobby.receive(c.player, { type: 'find', game: 'scream' })
  expect(b.inbox.at(-1)).toMatchObject({ type: 'matched', them: 'BR' })
})

test('someone who vanished without closing is skipped', () => {
  const { lobby, join, wait } = setup()
  const [ghost, b] = [join('IN'), join('JP')]
  lobby.receive(ghost.player, { type: 'find', game: 'scream' })
  wait(60_000)
  lobby.receive(b.player, { type: 'find', game: 'scream' })
  expect(b.types()).toEqual(['waiting'])
})

test('saved screams are offered, but never your own', () => {
  const { lobby, join, stored } = setup()
  const [a, b] = [join('IN'), join('JP')]
  for (const { player } of [a, b]) lobby.receive(player, { type: 'find', game: 'scream' })
  lobby.receive(a.player, FINISH)
  expect(stored()).toEqual([
    { game: 'scream', country: 'IN', score: 80, time: 4, letters: [0.5, 0.9] },
  ])
  lobby.leave(b.player)
  lobby.receive(a.player, { type: 'find', game: 'scream' })
  expect(a.inbox.at(-1)).toEqual({ type: 'waiting', saved: false })
  lobby.receive(a.player, { type: 'saved' })
  expect(a.types().at(-1)).toBe('waiting')

  const c = join('BR')
  lobby.leave(a.player)
  lobby.receive(c.player, { type: 'find', game: 'scream' })
  expect(c.inbox).toEqual([{ type: 'waiting', saved: true }])
  lobby.receive(c.player, { type: 'saved' })
  expect(c.inbox[1]).toMatchObject({ type: 'matched', them: 'IN', saved: { score: 80 } })
  // Taken out of the queue, so nobody live is matched with them now.
  const d = join('FR')
  lobby.receive(d.player, { type: 'find', game: 'scream' })
  expect(d.types()).toEqual(['waiting'])
})

test('screamers and smashers are never mixed', () => {
  const { lobby, join, stored } = setup()
  const [a, b, c] = [join('IN'), join('JP'), join('BR')]
  lobby.receive(a.player, { type: 'find', game: 'scream' })
  lobby.receive(b.player, { type: 'find', game: 'smash' })
  expect(b.types()).toEqual(['waiting'])
  lobby.receive(c.player, { type: 'find', game: 'smash' })
  expect(c.inbox[0]).toMatchObject({ type: 'matched', them: 'JP' })
  expect(a.types()).toEqual(['waiting'])

  // Only broken jars are saved, and only for the same game.
  lobby.receive(b.player, { ...FINISH, score: 99 })
  expect(stored()).toEqual([])
  lobby.receive(c.player, { ...FINISH, score: 100 })
  expect(stored()).toHaveLength(1)
  const [d, e] = [join('FR'), join('DE')]
  lobby.receive(d.player, { type: 'find', game: 'smash' })
  expect(d.inbox[0]).toEqual({ type: 'waiting', saved: true })
  lobby.leave(a.player)
  lobby.receive(e.player, { type: 'find', game: 'scream' })
  expect(e.inbox[0]).toEqual({ type: 'waiting', saved: false })
})

test('an impossible smashing time is slowed down and not saved', () => {
  const { lobby, join, stored } = setup()
  const [a, b] = [join('IN'), join('JP')]
  for (const { player } of [a, b]) lobby.receive(player, { type: 'find', game: 'smash' })
  lobby.receive(a.player, { type: 'finish', score: 100, time: 0, letters: [] })
  expect(b.inbox.at(-1)).toMatchObject({ type: 'finish', time: 1.5 })
  expect(stored()).toEqual([])
})

test('floods are dropped', () => {
  const { lobby, join } = setup()
  const [a, b] = [join('IN'), join('JP')]
  for (const { player } of [a, b]) lobby.receive(player, { type: 'find', game: 'scream' })
  for (let i = 0; i < 500; i++) lobby.receive(a.player, { type: 'level', level: 1, pressure: 0 })
  expect(b.inbox.length).toBeLessThan(30)
})

test('bad messages are rejected or clamped', () => {
  for (const raw of ['', 'null', '7', '{"type":"admin"}', '{"type":"finish"}', '{"type":"find"}', 'x'.repeat(3000), 5]) {
    expect(parseToServer(raw)).toBeNull()
  }
  expect(parseToServer('{"type":"finish","score":9999,"time":-4,"letters":[5,"x",null,0.5]}')).toEqual({
    type: 'finish',
    score: 100,
    time: 0,
    letters: [1, 0, 0, 0.5],
  })
})

test('ties go to the jar that burst first', () => {
  const finish = (score: number, time: number) => ({ score, time, letters: [] })
  expect(verdict(finish(90, 5), finish(80, 3))).toBe('win')
  expect(verdict(finish(100, 3), finish(100, 3.4))).toBe('win')
  expect(verdict(finish(100, 4), finish(100, 3.4))).toBe('lose')
  expect(verdict(finish(100, 3), finish(100, 3))).toBe('draw')
})
