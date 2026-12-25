/**
 * Sounds are rendered to buffers up front. Playing a buffer costs next to
 * nothing, so the 3D scene can't starve the audio and cause gaps.
 */

const RATE = 44_100

export type Sounds = {
  /** From a small crack to a huge blast. */
  blasts: AudioBuffer[]
  gather: AudioBuffer
  clinks: AudioBuffer[]
}

async function render(
  seconds: number,
  peak: number,
  draw: (context: OfflineAudioContext) => void,
): Promise<AudioBuffer> {
  const context = new OfflineAudioContext(2, seconds * RATE, RATE)
  draw(context)
  const buffer = await context.startRendering()
  // Dozens of random pieces add up differently each time, so level them after.
  const channels = [buffer.getChannelData(0), buffer.getChannelData(1)]
  let loudest = 0
  for (const samples of channels) {
    for (const sample of samples) loudest = Math.max(loudest, Math.abs(sample))
  }
  for (const samples of channels) {
    for (let i = 0; i < samples.length; i++) samples[i] *= peak / (loudest || 1)
  }
  return buffer
}

/** `soft` rounds off the top end, which phone speakers make harsh. */
export async function renderSounds(soft: boolean): Promise<Sounds> {
  const [small, medium, huge, gather, ...clinks] = await Promise.all([
    renderBlast(0.15, soft),
    renderBlast(0.55, soft),
    renderBlast(1, soft),
    renderGather(soft),
    ...[0, 1, 2, 3].map((i) =>
      render(0.6, 0.3, (context) => addClink(context, output(context, soft), 0, 1500 + i * 260, 0.5, 0)),
    ),
  ])
  return { blasts: [small, medium, huge], gather, clinks }
}

function output(context: OfflineAudioContext, soft: boolean) {
  const filter = context.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = soft ? 4200 : 8500
  filter.connect(context.destination)
  return filter
}

function renderBlast(power: number, soft: boolean) {
  return render(4.5, 0.4 + power * 0.5, (context) => {
    const out = output(context, soft)

    // The thump. The upper two voices are the ones a phone can play.
    const thumps = [
      { from: 120, to: 34, volume: 0.9, seconds: 1.5 },
      { from: 420, to: 130, volume: 0.45, seconds: 0.5 },
      { from: 880, to: 420, volume: soft ? 0.22 : 0.12, seconds: 0.35 },
    ]
    for (const { from, to, volume, seconds } of thumps) {
      const osc = context.createOscillator()
      const gain = context.createGain()
      osc.frequency.setValueAtTime(from, 0)
      osc.frequency.exponentialRampToValueAtTime(to, seconds * 0.6)
      gain.gain.setValueAtTime(0, 0)
      gain.gain.linearRampToValueAtTime(volume * power, 0.006)
      gain.gain.exponentialRampToValueAtTime(0.0001, seconds)
      osc.connect(gain).connect(out)
      osc.start()
      osc.stop(seconds)
    }

    // The burst of air and breaking glass.
    const noise = context.createBufferSource()
    const filter = context.createBiquadFilter()
    const gain = context.createGain()
    noise.buffer = createNoise(context, 2)
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(soft ? 3200 : 6500, 0)
    filter.frequency.exponentialRampToValueAtTime(280, 1.3)
    gain.gain.setValueAtTime(0, 0)
    gain.gain.linearRampToValueAtTime(0.35 + power * 0.35, 0.004)
    gain.gain.exponentialRampToValueAtTime(0.0001, 0.5 + power * 1.2)
    noise.connect(filter).connect(gain).connect(out)
    noise.start()

    // Pieces landing: thick at first, then the last few.
    const pieces = 22 + power * 70
    for (let i = 0; i < pieces; i++) {
      const at = 0.02 + Math.random() ** 2.2 * (1.4 + power * 1.8)
      const pitch = 1100 + Math.random() ** 1.6 * 4200
      const volume = (0.05 + Math.random() * 0.11) * (1 - at / 4.2)
      addClink(context, out, at, pitch, volume, Math.random() * 1.8 - 0.9)
    }
  })
}

/** Glass flying back together: tinkles that crowd in, then one solid clunk. */
function renderGather(soft: boolean) {
  return render(3.2, 0.3, (context) => {
    const out = output(context, soft)
    for (let i = 0; i < 46; i++) {
      const at = 2.4 * Math.random() ** 0.5
      addClink(context, out, at, 1200 + (at / 2.4) * 1600 + Math.random() * 900, 0.05, Math.random() * 1.6 - 0.8)
    }
    addClink(context, out, 2.6, 720, 0.3, 0)
  })
}

/** One tap on glass. The overtones are uneven, which is what makes it glassy. */
function addClink(
  context: OfflineAudioContext,
  destination: AudioNode,
  at: number,
  pitch: number,
  volume: number,
  pan: number,
) {
  const panner = context.createStereoPanner()
  panner.pan.value = pan
  panner.connect(destination)
  for (const [ratio, share] of [[1, 1], [2.32, 0.45], [4.25, 0.18]]) {
    const osc = context.createOscillator()
    const gain = context.createGain()
    const length = (0.1 + 260 / pitch) / Math.sqrt(ratio)
    osc.frequency.value = Math.min(pitch * ratio, 14_000)
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(volume * share, at + 0.003)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
    osc.connect(gain).connect(panner)
    osc.start(at)
    osc.stop(at + length)
  }
}

function createNoise(context: BaseAudioContext, seconds: number): AudioBuffer {
  const buffer = context.createBuffer(2, RATE * seconds, RATE)
  for (let channel = 0; channel < 2; channel++) {
    const samples = buffer.getChannelData(channel)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  }
  return buffer
}
