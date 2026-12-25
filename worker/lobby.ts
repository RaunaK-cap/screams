import { COUNTDOWN_MS, type Finish, type Game, PING_MS, type ToPage, type ToServer } from '../src/lib/protocol'
import { BROKEN } from '../src/lib/race'

export type SavedScream = Finish & { country: string | null; game: Game }

/** For each game. */
const MOST_SAVED = 200
/** Whispers and unbroken jars make dull opponents. */
const WORTH_SAVING = { scream: 20, smash: BROKEN }
/** No thumb is faster than this, so any quicker time is made up. */
const FASTEST_SMASH_SECONDS = 1.5
/** A player who has missed two pings has probably gone. */
const GONE_AFTER_MS = PING_MS * 2.5
/** Far more than the page ever sends. */
const MOST_PER_SECOND = 25

export class Player {
  game: Game = 'scream'
  opponent: Player | null = null
  /** The match has started and this player has not finished. */
  playing = false
  wantsRematch = false
  /** Their own last turn, so they are never matched against themselves. */
  ownTurn: SavedScream | null = null
  lastSeen = 0
  private windowStart = 0
  private sentInWindow = 0
  readonly country: string | null
  readonly send: (message: ToPage) => void

  constructor(country: string | null, send: (message: ToPage) => void) {
    this.country = country
    this.send = send
  }

  tooChatty(now: number) {
    if (now - this.windowStart > 1000) {
      this.windowStart = now
      this.sentInWindow = 0
    }
    return ++this.sentInWindow > MOST_PER_SECOND
  }
}

/** Pairs strangers up and passes their loudness across. Knows nothing of Cloudflare. */
export class Lobby {
  private queue: Player[] = []
  private saved: SavedScream[]
  private save: (saved: SavedScream[]) => void
  private now: () => number

  constructor(saved: SavedScream[], save: (saved: SavedScream[]) => void, now = Date.now) {
    this.saved = saved
    this.save = save
    this.now = now
  }

  receive(player: Player, message: ToServer) {
    const now = this.now()
    player.lastSeen = now
    if (player.tooChatty(now)) return
    switch (message.type) {
      case 'find':
        return this.find(player, message.game)
      case 'saved':
        return this.playSaved(player)
      case 'level':
        if (player.playing) player.opponent?.send(message)
        return
      case 'finish':
        return this.finish(player, message)
      case 'rematch':
        return this.rematch(player)
    }
  }

  leave(player: Player) {
    this.queue = this.queue.filter((other) => other !== player)
    this.part(player)
  }

  private find(player: Player, game: Game) {
    this.leave(player)
    player.game = game
    const now = this.now()
    this.queue = this.queue.filter((other) => now - other.lastSeen < GONE_AFTER_MS)
    const other = this.queue.find((waiting) => waiting.game === game)
    if (other) {
      this.queue = this.queue.filter((waiting) => waiting !== other)
      this.match(player, other)
    } else {
      this.queue.push(player)
      player.send({ type: 'waiting', saved: this.choicesFor(player).length > 0 })
    }
  }

  private match(a: Player, b: Player) {
    for (const [player, other] of [[a, b], [b, a]]) {
      player.opponent = other
      player.playing = true
      player.wantsRematch = false
      player.send({
        type: 'matched',
        you: player.country,
        them: other.country,
        startIn: COUNTDOWN_MS,
        saved: null,
      })
    }
  }

  private playSaved(player: Player) {
    // They may have been matched with someone live a moment ago.
    if (!this.queue.includes(player)) return
    const choices = this.choicesFor(player)
    if (choices.length === 0) return
    this.leave(player)
    const { country, score, time, letters } = choices[Math.floor(Math.random() * choices.length)]
    player.playing = true
    player.send({
      type: 'matched',
      you: player.country,
      them: country,
      startIn: COUNTDOWN_MS,
      saved: { score, time, letters },
    })
  }

  private choicesFor(player: Player) {
    return this.saved.filter((turn) => turn.game === player.game && turn !== player.ownTurn)
  }

  private finish(player: Player, { score, time: claimed, letters }: Finish) {
    if (!player.playing) return
    player.playing = false
    const { game, country } = player
    const madeUp = game === 'smash' && score === BROKEN && claimed < FASTEST_SMASH_SECONDS
    const time = madeUp ? FASTEST_SMASH_SECONDS : claimed
    player.opponent?.send({ type: 'finish', score, time, letters })
    if (madeUp || score < WORTH_SAVING[game]) return
    player.ownTurn = { game, country, score, time, letters }
    const [same, others] = [true, false].map((wanted) =>
      this.saved.filter((turn) => (turn.game === game) === wanted),
    )
    this.saved = [...others, ...same.slice(1 - MOST_SAVED), player.ownTurn]
    this.save(this.saved)
  }

  private rematch(player: Player) {
    const { opponent } = player
    if (!opponent) return player.send({ type: 'left' })
    if (player.playing) return
    player.wantsRematch = true
    if (opponent.wantsRematch && !opponent.playing) this.match(player, opponent)
    else opponent.send({ type: 'rematch' })
  }

  private part(player: Player) {
    const { opponent } = player
    player.opponent = null
    player.playing = false
    player.wantsRematch = false
    if (!opponent) return
    opponent.opponent = null
    opponent.send({ type: 'left' })
  }
}
