import { type Finish, type Game, PING_MS, type ToPage, type ToServer } from './protocol'
import { BROKEN, brokenness } from './race'
import { LETTER_SECONDS, NEW_SCREAM, type Scream, stepScream } from './scream'

/** The line to the matchmaking server. */
export class DuelLink {
  private socket: WebSocket
  private unsent: ToServer[] = []
  private ping: ReturnType<typeof setInterval>
  private closed = false

  constructor(onMessage: (message: ToPage) => void, onLost: () => void) {
    this.socket = new WebSocket(`${window.location.origin.replace(/^http/, 'ws')}/api/duel`)
    this.socket.onopen = () => {
      for (const message of this.unsent) this.send(message)
      this.unsent = []
    }
    this.socket.onmessage = ({ data }) => {
      if (!this.closed) onMessage(JSON.parse(data))
    }
    this.socket.onclose = () => {
      if (this.closed) return
      this.close()
      onLost()
    }
    // Phone networks drop lines that go quiet.
    this.ping = setInterval(() => this.send({ type: 'ping' }), PING_MS)
  }

  send(message: ToServer) {
    if (this.socket.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message))
    else if (this.socket.readyState === WebSocket.CONNECTING && message.type !== 'ping') {
      this.unsent.push(message)
    }
  }

  close() {
    this.closed = true
    clearInterval(this.ping)
    this.socket.close()
  }
}

/** Follows the stranger's jar, from live messages or from a saved scream. */
export class Opponent {
  level = 0
  pressure = 0
  letters: number[] = []
  finish: Finish | null = null
  /** Seconds since their jar burst, once it has. */
  sinceBurst: number | null = null
  private heard = { level: 0, pressure: 0 }
  private saved: Finish | null
  private replay: Scream = NEW_SCREAM
  private game: Game

  constructor(saved: Finish | null, game: Game) {
    this.saved = saved
    this.game = game
  }

  hear(level: number, pressure: number) {
    this.heard = { level, pressure }
    if (level > 0.06) this.letters = [...this.letters, level]
  }

  /** Ends a saved race early, because you broke yours first. */
  stop() {
    if (!this.saved || this.finish) return
    const { time, letters } = this.replay
    this.finish = { score: brokenness(this.pressure), time: Math.round(time * 1000) / 1000, letters }
  }

  /** Call every frame while screaming. Returns true on the frame their jar bursts. */
  step(dt: number): boolean {
    if (this.sinceBurst !== null) {
      this.sinceBurst += dt
      return false
    }
    if (this.saved && !this.finish) this.stepReplay(dt, this.saved)
    else {
      // Messages arrive a few times a second. Easing hides the steps.
      const ease = 1 - Math.exp(-dt * 12)
      this.level += (this.heard.level - this.level) * ease
      this.pressure += (this.heard.pressure - this.pressure) * ease
    }
    if (!this.finish) return false
    this.letters = this.finish.letters
    this.level = 0
    if (this.finish.score < BROKEN) this.pressure = this.finish.score / BROKEN
    this.sinceBurst = 0
    return true
  }

  private stepReplay(dt: number, saved: Finish) {
    const loudness = saved.letters[Math.floor(this.replay.voiced / LETTER_SECONDS)] ?? 0
    this.replay = stepScream(this.replay, dt, loudness)
    this.level = this.replay.level
    // Taps fill a jar steadily, however hard they sound.
    const steady = ((this.replay.time / saved.time) * saved.score) / BROKEN
    this.pressure = this.game === 'smash' ? Math.min(1, steady) : this.replay.pressure
    this.letters = this.replay.letters
    if (this.replay.time >= saved.time) this.finish = saved
  }
}
