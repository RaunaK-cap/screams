import { useCallback, useEffect, useRef, useState } from 'react'
import { Mic } from './audio/mic'
import { Speaker } from './audio/speaker'
import { Panel, Problem, SmashSurface, TargetField } from './components'
import { drawLetters, FONT } from './lib/letters'
import { GATHER_SECONDS } from './lib/layout'
import {
  fadeTaps,
  NEW_SCREAM,
  outcome,
  rankOf,
  scoreOf,
  type Scream,
  stepScream,
  TAP_KICK,
} from './lib/scream'
import { drawCard, type Result, share, toFile } from './lib/share'
import { applyTheme, darken, loadDark, saveDark, themeForVisit } from './lib/themes'
import type { JarScene } from './scene/scene'

/** intro → gather → hush → scream → blast → result → gather */
type Phase =
  | 'intro'
  | 'gather'
  | 'hush'
  | 'scream'
  | 'blast'
  | 'result'
  | 'blocked'
  | 'no-mic'
  | 'heard-nothing'

/** How long the room is measured before the scream. */
const HUSH_SECONDS = 1.3
const BLAST_SECONDS = 2.6
/** When the picture for sharing is taken: the pieces are out but still close. */
const SNAPSHOT_AT = 0.3

// Chosen once per page load, outside React so re-renders can't change it.
const theme = themeForVisit()
const darkTheme = darken(theme)
const startsDark = loadDark()
applyTheme(startsDark ? darkTheme : theme)

const vibrate = (pattern: number | number[]) => navigator.vibrate?.(pattern)

export default function App() {
  const [phase, setPhase] = useState<Phase>('intro')
  /** The words on screen when Start was pressed, so they can fade out. */
  const [leaving, setLeaving] = useState<Phase>('intro')
  const [quiet, setQuiet] = useState(false)
  const [target, setTarget] = useState('')
  const [waiting, setWaiting] = useState(false)
  const [started, setStarted] = useState(false)
  const [muted, setMuted] = useState(false)
  const [dark, setDark] = useState(startsDark)
  const [result, setResult] = useState<Result | null>(null)

  const container = useRef<HTMLDivElement>(null)
  const lettering = useRef<HTMLCanvasElement>(null)
  const prompt = useRef<HTMLParagraphElement>(null)
  const scene = useRef<JarScene | null>(null)
  const speaker = useRef<Speaker | null>(null)
  const picture = useRef<File | null>(null)
  // Everything the frame loop reads. Kept out of state so 60fps never re-renders React.
  const live = useRef({
    phase: 'intro' as Phase,
    quiet: false,
    dark: startsDark,
    target: '',
    /** Seconds into the current phase. */
    elapsed: 0,
    scream: NEW_SCREAM as Scream,
    mic: null as Mic | null,
    /** Goes up with every start, so a late answer to an old request is ignored. */
    attempt: 0,
    tapEnergy: 0,
    lettersDrawn: 0,
    snapshot: null as HTMLCanvasElement | null,
  })

  const goTo = useCallback((next: Phase) => {
    live.current.phase = next
    live.current.elapsed = 0
    setPhase(next)
  }, [])

  const closeMic = useCallback(() => {
    live.current.attempt++
    live.current.mic?.close()
    live.current.mic = null
    speaker.current?.stopListening()
  }, [])

  const paintLetters = useCallback(() => {
    const canvas = lettering.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    const ratio = Math.min(window.devicePixelRatio, 2)
    const width = Math.round(canvas.clientWidth * ratio)
    const height = Math.round(canvas.clientHeight * ratio)
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    context.clearRect(0, 0, width, height)
    const { scream, quiet, dark } = live.current
    context.fillStyle = (dark ? darkTheme : theme).shout
    drawLetters(context, scream.letters, quiet, {
      x: width * 0.02,
      y: height * 0.09,
      width: width * 0.96,
      height: height * 0.8,
    })
  }, [])

  useEffect(() => {
    const element = container.current!
    const state = live.current
    const speakers = new Speaker(window.matchMedia('(pointer: coarse)').matches)
    speaker.current = speakers
    let disposed = false
    let frame = 0
    let last = performance.now()

    const fonts = Promise.all([900, 700].map((weight) => document.fonts.load(`${weight} 100px ${FONT}`)))
    // Three.js is loaded on its own so the page is usable straight away.
    Promise.all([import('./scene/scene'), fonts.catch(() => null)])
      .then(([{ JarScene }]) => {
        if (disposed) return
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        const created = new JarScene(element, reduced, theme)
        created.setLabel(state.target)
        // Start may have been pressed while this was still loading.
        if (state.phase !== 'intro') created.gather()
        scene.current = created
      })
      // The game still works without the jar: the lettering shows the scream.
      .catch((error: unknown) => console.error('Could not start the 3D scene', error))

    const burst = () => {
      const score = scoreOf(state.scream)
      closeMic()
      scene.current?.shatter(score / 100)
      speakers.blast(score / 100)
      vibrate(score > 60 ? [60, 40, 160] : [40])
      state.snapshot = null
      picture.current = null
      setResult({
        score,
        rank: rankOf(score, state.quiet),
        target: state.target,
        quiet: state.quiet,
        letters: state.scream.letters,
      })
      goTo('blast')
    }

    const scream = (dt: number) => {
      state.tapEnergy = fadeTaps(state.tapEnergy, dt)
      const input = state.quiet ? Math.min(1, state.tapEnergy) : (state.mic?.level() ?? 0)
      state.scream = stepScream(state.scream, dt, input)
      const { level, letters } = state.scream
      if (letters.length > 0 && state.lettersDrawn === 0) setStarted(true)
      if (letters.length > 0) paintLetters()
      state.lettersDrawn = letters.length
      if (prompt.current) prompt.current.style.fontStretch = `${50 + Math.sqrt(level) * 100}%`

      const ending = outcome(state.scream)
      if (ending === 'burst') burst()
      if (ending === 'heard-nothing') {
        closeMic()
        goTo('heard-nothing')
      }
    }

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick)
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      state.elapsed += dt
      if (state.phase === 'gather' && state.elapsed >= GATHER_SECONDS) {
        if (state.quiet) goTo('scream')
        else if (state.mic) goTo('hush')
        else setWaiting(true)
      } else if (state.phase === 'hush') {
        // Skip the start, which can still hold the last of the page's own sound.
        if (state.elapsed > 0.3) state.mic?.measureRoom()
        if (state.elapsed >= HUSH_SECONDS) goTo('scream')
      } else if (state.phase === 'scream') scream(dt)
      else if (state.phase === 'blast' && state.elapsed >= BLAST_SECONDS) goTo('result')

      const listening = state.phase === 'scream'
      scene.current?.render(dt, listening ? state.scream.level : 0, listening ? state.scream.pressure : 0)
      if (state.phase === 'blast' && !state.snapshot && state.elapsed >= SNAPSHOT_AT) {
        state.snapshot = scene.current?.snapshot() ?? null
      }
    }
    frame = requestAnimationFrame(tick)

    const observer = new ResizeObserver(() => {
      scene.current?.resize()
      paintLetters()
    })
    observer.observe(element)

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return
      scene.current?.setPointer(
        (event.clientX / window.innerWidth) * 2 - 1,
        1 - (event.clientY / window.innerHeight) * 2,
      )
    }
    // Never keep listening in the background.
    const onVisibility = () => {
      const { phase } = state
      if (!document.hidden || state.quiet) return
      if (phase === 'gather' || phase === 'hush' || phase === 'scream') {
        closeMic()
        goTo('heard-nothing')
      }
    }
    window.addEventListener('pointermove', onPointerMove)
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      disposed = true
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('pointermove', onPointerMove)
      document.removeEventListener('visibilitychange', onVisibility)
      closeMic()
      scene.current?.dispose()
      scene.current = null
      speakers.dispose()
    }
  }, [closeMic, goTo, paintLetters])

  // Drawn ahead of time: phones only open the share sheet straight from a tap.
  useEffect(() => {
    if (phase !== 'result' || !result) return
    let stale = false
    void toFile(drawCard(result, dark ? darkTheme : theme, live.current.snapshot)).then((file) => {
      if (!stale) picture.current = file
    })
    return () => {
      stale = true
    }
  }, [phase, result, dark])

  const start = (quietly: boolean) => {
    const state = live.current
    const jarIsWhole = phase !== 'intro' && phase !== 'result'
    const words = target.trim()
    closeMic()
    const attempt = state.attempt
    state.quiet = quietly
    state.target = words
    state.scream = NEW_SCREAM
    state.tapEnergy = 0
    state.lettersDrawn = 0
    setQuiet(quietly)
    setLeaving(phase)
    setStarted(false)
    setWaiting(false)
    speaker.current?.stop()
    speaker.current?.unlock(!quietly)
    scene.current?.setLabel(words)
    scene.current?.gather()
    goTo('gather')
    if (jarIsWhole) state.elapsed = GATHER_SECONDS
    else speaker.current?.gather()
    if (quietly) return

    const lost = () => {
      if (live.current.attempt !== attempt) return
      closeMic()
      goTo('no-mic')
    }
    Mic.open(lost).then(
      (mic) => {
        if (live.current.attempt === attempt) live.current.mic = mic
        else mic.close()
      },
      (error: unknown) => {
        if (live.current.attempt !== attempt) return
        closeMic()
        const denied = error instanceof DOMException && error.name === 'NotAllowedError'
        goTo(denied ? 'blocked' : 'no-mic')
      },
    )
  }

  const smash = () => {
    live.current.tapEnergy += TAP_KICK
    scene.current?.nudge()
    speaker.current?.clink()
    vibrate(8)
  }

  const toggleDark = () => {
    const next = !dark
    live.current.dark = next
    setDark(next)
    saveDark(next)
    applyTheme(next ? darkTheme : theme)
    paintLetters()
  }

  const toggleMuted = () => {
    setMuted(!muted)
    speaker.current?.setMuted(!muted)
  }

  const shows = (panel: Phase) => phase === panel || (phase === 'gather' && leaving === panel)
  const hasProblem = phase === 'blocked' || phase === 'no-mic' || phase === 'heard-nothing'
  const showsLetters = phase === 'scream' || phase === 'blast' || phase === 'result'

  return (
    <main className="backdrop relative h-dvh overflow-hidden select-none">
      <canvas
        ref={lettering}
        aria-hidden="true"
        className="absolute inset-0 size-full transition-opacity duration-500"
        style={{ opacity: showsLetters && (started || phase !== 'scream') ? 1 : 0 }}
      />
      <div
        ref={container}
        aria-hidden="true"
        className="absolute inset-0 transition-opacity duration-500"
        style={{ opacity: hasProblem ? 0.2 : 1 }}
      />

      {shows('intro') && (
        <Panel leaving={phase === 'gather'}>
          <h1 className="shout -ml-[0.04em] text-[min(13.4vw,25dvh,calc(52dvh-155px))]">
            Scream
            <br />
            Jar
          </h1>
          <form
            onSubmit={(event) => {
              event.preventDefault()
              start(false)
            }}
          >
            <div className="mt-6 sm:mt-8">
              <TargetField value={target} onChange={setTarget} />
            </div>
            <div className="mt-6 flex flex-wrap items-center gap-x-7 gap-y-2 text-lg">
              <button type="submit" className="lid-button">
                Start
              </button>
              <button type="button" className="text-button" onClick={() => start(true)}>
                Can’t scream right now?
              </button>
            </div>
          </form>
          <p className="mt-5 max-w-md text-base text-pretty text-cream/85">
            Your mic only measures how loud you are, on this device. Nothing is recorded, saved or
            sent.
          </p>
        </Panel>
      )}

      {(phase === 'gather' || phase === 'hush' || phase === 'scream') && (
        <div
          className="pointer-events-none absolute inset-x-0 top-[max(1.5rem,env(safe-area-inset-top))] px-6 text-center"
          aria-live="polite"
        >
          {phase === 'gather' && waiting && (
            <p className="text-2xl font-bold text-balance">Allow your mic so the jar can hear you</p>
          )}
          {phase === 'hush' && <p className="shout text-5xl">Shh…</p>}
          {phase === 'scream' && (
            <p ref={prompt} className="shout text-[min(12.6vw,15dvh)] whitespace-nowrap">
              {quiet ? 'Smash it!' : 'Scream!'}
            </p>
          )}
        </div>
      )}

      {phase === 'scream' && quiet && (
        <>
          <SmashSurface onSmash={smash} />
          {!started && (
            <p className="pointer-events-none absolute inset-x-0 bottom-[max(1.75rem,env(safe-area-inset-bottom))] px-6 text-center text-lg">
              Tap as fast as you can, or hammer the space bar
            </p>
          )}
        </>
      )}

      {shows('result') && result && (
        <Panel leaving={phase === 'gather'}>
          <div role="status">
            <p className="flex flex-wrap items-end gap-x-4 gap-y-2">
              <span className="shout text-[min(30vw,30dvh)] text-lid">{result.score}</span>
              <span className="pb-1 text-lg whitespace-nowrap sm:text-2xl">scream power</span>
            </p>
            <h2 className="shout mt-3 text-[min(8vw,4rem)]">{result.rank}</h2>
            {result.target && <p className="mt-2 text-xl">at {result.target}</p>}
          </div>
          <div className="mt-7 flex flex-wrap items-center gap-x-7 gap-y-3 text-lg">
            <button type="button" className="lid-button" onClick={() => start(result.quiet)}>
              Go again
            </button>
            <button
              type="button"
              className="text-button"
              onClick={() => {
                share(result, picture.current).catch((error: unknown) =>
                  console.error('Could not share', error),
                )
              }}
            >
              Share my scream
            </button>
            <button type="button" className="text-button" onClick={() => goTo('intro')}>
              Start over
            </button>
          </div>
        </Panel>
      )}

      {phase === 'blocked' && (
        <Problem
          title="Let the jar hear you"
          text="Your browser is blocking the mic. Allow it for this page in the address bar, then ask again. If you opened this inside another app, open it in your browser."
          action="Ask again"
          onAction={() => start(false)}
          onSmash={() => start(true)}
        />
      )}
      {phase === 'no-mic' && (
        <Problem
          title="No mic found"
          text="Plug one in, or close any other app that is using it."
          action="Try again"
          onAction={() => start(false)}
          onSmash={() => start(true)}
        />
      )}
      {phase === 'heard-nothing' && (
        <Problem
          title="Not a peep"
          text="The jar didn’t hear a scream. Get closer to your mic and let it out."
          action="Try again"
          onAction={() => start(false)}
          onSmash={() => start(true)}
        />
      )}

      {(phase === 'intro' || phase === 'result') && (
        <div className="absolute top-[max(0.5rem,env(safe-area-inset-top))] right-6 flex gap-6 text-base sm:right-12">
          <button type="button" className="text-button" onClick={toggleDark}>
            {dark ? 'Light mode' : 'Dark mode'}
          </button>
          <button type="button" aria-pressed={muted} className="text-button" onClick={toggleMuted}>
            Sound {muted ? 'off' : 'on'}
          </button>
        </div>
      )}
    </main>
  )
}
