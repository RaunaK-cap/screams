import { renderSounds, type Sounds } from './render'

/** Seconds queued ahead. The browser default runs dry while the page draws. */
const LATENCY = 0.15

type SessionType = 'playback' | 'play-and-record'

/** iPhones need to be told whether the page plays, or plays and listens. */
function setSession(type: SessionType) {
  const { audioSession } = navigator as Navigator & { audioSession?: { type: string } }
  if (audioSession) audioSession.type = type
}

/** Plays the page's own sounds. Nothing plays while the microphone is measuring. */
export class Speaker {
  private context: AudioContext | null = null
  private sounds: Sounds | null = null
  private playing = new Set<AudioBufferSourceNode>()
  private muted = false

  constructor(phone: boolean) {
    renderSounds(phone)
      .then((sounds) => {
        this.sounds = sounds
      })
      .catch((error: unknown) => console.error('Could not prepare the sound', error))
  }

  /** Must be called from a tap, or the browser keeps the page silent. */
  unlock(listening: boolean) {
    setSession(listening ? 'play-and-record' : 'playback')
    this.context ??= new AudioContext({ latencyHint: LATENCY })
    void this.context.resume()
  }

  /** Call once the microphone is off: iPhones play quietly until this changes. */
  stopListening() {
    setSession('playback')
    void this.context?.resume()
  }

  setMuted(muted: boolean) {
    this.muted = muted
    if (muted) this.stop()
  }

  gather() {
    this.play(this.sounds?.gather)
  }

  clink() {
    const clinks = this.sounds?.clinks
    if (clinks) this.play(clinks[Math.floor(Math.random() * clinks.length)])
  }

  blast(power: number) {
    this.play(this.sounds?.blasts[power < 0.4 ? 0 : power < 0.75 ? 1 : 2])
  }

  stop() {
    for (const source of this.playing) source.stop()
    this.playing.clear()
  }

  dispose() {
    void this.context?.close()
    this.context = null
  }

  private play(sound: AudioBuffer | undefined) {
    if (!sound || !this.context || this.muted) return
    const source = this.context.createBufferSource()
    source.buffer = sound
    source.connect(this.context.destination)
    source.onended = () => this.playing.delete(source)
    this.playing.add(source)
    source.start()
  }
}
