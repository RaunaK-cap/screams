import { COUNTDOWN_MS, type Finish, PING_MS, type ToPage, type ToServer } from '../src/lib/protocol'

export type SavedScream = Finish & { country: string | null }

const MOST_SAVED = 200
/** Quieter screams make dull opponents. */
const WORTH_SAVING = 20
/** A player who has missed two pings has probably gone. */
const GONE_AFTER_MS = PING_MS * 2.5
/** Far more than the page ever sends. */
const MOST_PER_SECOND = 25

export class Player {
  opponent: Player | null = null
  /** The match has started and this player has not finished. */
  playing = false
  wantsRematch = false
  /** Their own last scream, so they are never matched against themselves. */
  ownScream: SavedScream | null = null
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
        return this.find(player)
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

  private find(player: Player) {
    this.leave(player)
    const now = this.now()
    this.queue = this.queue.filter((other) => now - other.lastSeen < GONE_AFTER_MS)
    const other = this.queue.shift()
    if (other) this.match(player, other)
    else {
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
    const { country, ...scream } = choices[Math.floor(Math.random() * choices.length)]
    player.playing = true
    player.send({
      type: 'matched',
      you: player.country,
      them: country,
      startIn: COUNTDOWN_MS,
      saved: scream,
    })
  }

  private choicesFor(player: Player) {
    return this.saved.filter((scream) => scream !== player.ownScream)
  }

  private finish(player: Player, { score, time, letters }: Finish) {
    if (!player.playing) return
    player.playing = false
    player.opponent?.send({ type: 'finish', score, time, letters })
    if (score < WORTH_SAVING) return
    player.ownScream = { country: player.country, score, time, letters }
    this.saved = [...this.saved, player.ownScream].slice(-MOST_SAVED)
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
