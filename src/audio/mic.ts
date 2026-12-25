import { levelFromDb } from '../lib/scream'

/**
 * Measures how loud the microphone is. The sound goes into an analyser and
 * nowhere else: it is never recorded, stored, played or sent.
 */
export class Mic {
  private stream: MediaStream
  private context: AudioContext
  private analyser: AnalyserNode
  private samples: Float32Array<ArrayBuffer>
  private roomReadings: number[] = []
  private room = -60

  static async open(onLost: () => void): Promise<Mic> {
    // Created before the wait, while the browser still counts this as a tap.
    const context = new AudioContext()
    void context.resume()
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        // These would all flatten a scream. iPhones may ignore the request.
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      })
      stream.getAudioTracks()[0].addEventListener('ended', onLost)
      if (context.state === 'suspended') void context.resume()
      return new Mic(stream, context)
    } catch (error) {
      void context.close()
      throw error
    }
  }

  private constructor(stream: MediaStream, context: AudioContext) {
    this.stream = stream
    this.context = context
    this.analyser = context.createAnalyser()
    this.analyser.fftSize = 2048
    this.samples = new Float32Array(this.analyser.fftSize)
    context.createMediaStreamSource(stream).connect(this.analyser)
  }

  /** Call every frame while the room is quiet. */
  measureRoom() {
    const db = this.decibels()
    // The first readings after opening can be digital silence.
    if (db > -100) this.roomReadings.push(db)
    if (this.roomReadings.length === 0) return
    const sorted = this.roomReadings.toSorted((a, b) => a - b)
    // Capped, so someone who screams too early doesn't become the background.
    this.room = Math.min(-32, sorted[Math.floor(sorted.length / 2)])
  }

  level(): number {
    return levelFromDb(this.decibels(), this.room)
  }

  close() {
    for (const track of this.stream.getTracks()) track.stop()
    void this.context.close()
  }

  private decibels(): number {
    this.analyser.getFloatTimeDomainData(this.samples)
    let sum = 0
    for (const sample of this.samples) sum += sample * sample
    return 10 * Math.log10(sum / this.samples.length + 1e-12)
  }
}
