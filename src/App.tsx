import { useCallback, useEffect, useRef, useState } from 'react'
import { Mic } from './audio/mic'
import { Speaker } from './audio/speaker'
import { Panel, Problem, SmashSurface, TargetField } from './components'
import { Choose, DuelResultPanel, Names, Search } from './duelScreens'
import { countryTitle } from './lib/country'
import { DuelLink, Opponent } from './lib/duel'
import { drawLetters, FONT } from './lib/letters'
import { GATHER_SECONDS } from './lib/layout'
import { type Finish, type Game, type ToPage, verdict } from './lib/protocol'
import { BROKEN, brokenness, raceOutcome, TAPS_TO_BREAK } from './lib/race'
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
import { drawCard, type Result, share, shortScore, toFile } from './lib/share'
import { applyTheme, darken, loadDark, pickTheme, saveDark, themeForVisit } from './lib/themes'
import type { JarScene } from './scene/scene'

/**
 * Alone: intro → gather → hush → scream → blast → result → gather
 * With a stranger: intro → choose → gather → search → versus → scream → blast → result
 */
type Phase =
  | 'intro'
  | 'choose'
  | 'gather'
  | 'hush'
  | 'search'
  | 'versus'
  | 'scream'
  | 'blast'
  | 'result'
  | 'blocked'
  | 'no-mic'
  | 'heard-nothing'
  | 'offline'

/** `next` looks for a new stranger, `rematch` asks the same one again. */
type Mode = 'solo' | 'quiet' | 'next' | 'rematch'

type Match = {
  game: Game
  them: string | null
  saved: boolean
  opponent: Opponent
  /** Clock time at which both start screaming. */
  startsAt: number
  mine: Finish | null
}

/** How long the room is measured before the scream. */
const HUSH_SECONDS = 1.3
const BLAST_SECONDS = 2.6
/** When the picture for sharing is taken: the pieces are out but still close. */
const SNAPSHOT_AT = 0.3
/** The room is measured at the end of the countdown, after the page goes quiet. */
const VERSUS_HUSH_SECONDS = 1.8
const LEVEL_EVERY_SECONDS = 0.2
/** A little longer than each game can last. By then a silent stranger has gone. */
const GIVE_UP_MS = { scream: 15_000, smash: 20_000 }
/** How long to look for someone live before suggesting a saved turn. */
const SLOW_SEARCH_SECONDS = 8

// Chosen once per page load, outside React so re-renders can't change it.
const theme = themeForVisit()
const darkTheme = darken(theme)
/** The stranger's jar is another flavour, so the two never look alike. */
const theirTheme = pickTheme(theme.name)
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
  const [mode, setMode] = useState<Mode>('solo')
  /** What is played against strangers. */
  const [game, setGame] = useState<Game>('scream')
  const [versus, setVersus] = useState<{ them: string | null; saved: boolean } | null>(null)
  const [scores, setScores] = useState<{ me: string | null; them: string | null }>({ me: null, them: null })
  const [count, setCount] = useState(0)
  const [slow, setSlow] = useState(false)
  const [savedReady, setSavedReady] = useState(false)
  const [connected, setConnected] = useState(false)
  const [theyWantRematch, setTheyWantRematch] = useState(false)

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
    mode: 'solo' as Mode,
    game: 'scream' as Game,
    taps: 0,
    link: null as DuelLink | null,
    match: null as Match | null,
    count: 0,
    slow: false,
    sinceLevel: 0,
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

  /** Hangs up on the stranger and puts their jar away. */
  const endDuel = useCallback(() => {
    const state = live.current
    state.link?.close()
    state.link = null
    state.match = null
    scene.current?.setDuel(false)
    setConnected(false)
    setVersus(null)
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
    const { scream, quiet, dark, match } = live.current
    context.fillStyle = (dark ? darkTheme : theme).shout
    if (match) {
      const box = { y: height * 0.16, width: width * 0.47, height: height * 0.64 }
      drawLetters(context, scream.letters, quiet, { ...box, x: width * 0.015 })
      drawLetters(context, match.opponent.letters, quiet, { ...box, x: width * 0.515 })
      return
    }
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
        created.mine.setLabel(state.target)
        // Start may have been pressed while this was still loading.
        if (state.phase !== 'intro') created.mine.gather()
        scene.current = created
      })
      // The game still works without the jar: the lettering shows the scream.
      .catch((error: unknown) => console.error('Could not start the 3D scene', error))

    const finish = (burst: boolean) => {
      const { scream, match } = state
      const racing = match?.game === 'smash'
      const screamed = burst ? scoreOf(scream) : 0
      const score = racing ? brokenness(scream.pressure) : screamed
      closeMic()
      if (burst) {
        scene.current?.mine.shatter(score / 100)
        speakers.blast(score / 100)
        vibrate(score > 60 ? [60, 40, 160] : [40])
      }
      state.snapshot = null
      picture.current = null
      if (match) {
        const mine = {
          score,
          // Rounded before it is used, so both pages compare the same numbers.
          time: Math.round(performance.now() - match.startsAt) / 1000,
          letters: scream.letters.map((loud) => Math.round(loud * 100) / 100),
        }
        match.mine = mine
        state.link?.send({ type: 'finish', ...mine })
        if (racing && burst) match.opponent.stop()
        setScores((scores) => ({ ...scores, me: shortScore(match.game, mine) }))
      } else {
        setResult({
          score,
          rank: rankOf(score, state.quiet),
          target: state.target,
          quiet: state.quiet,
          letters: scream.letters,
          duel: null,
        })
      }
      goTo('blast')
    }

    /** Keeps the stranger's jar moving while either of you is still going. */
    const followOpponent = (dt: number, { game, opponent }: Match) => {
      const burst = opponent.step(dt)
      paintLetters()
      if (!burst || !opponent.finish) return
      const { score } = opponent.finish
      // In a race, a jar that isn't fully broken stays standing.
      if (game === 'smash' ? score === BROKEN : score > 0) {
        scene.current?.theirs?.shatter(score / 100)
        // Their blast would land in your microphone and count as your scream.
        if (!state.mic) speakers.blast(score / 100)
      }
      const theirs = shortScore(game, opponent.finish)
      setScores((scores) => ({ ...scores, them: theirs }))
    }

    /** Shows the result once both jars have had their moment. */
    const settle = ({ game, mine, opponent, them, saved, startsAt }: Match) => {
      if (!mine || state.elapsed < BLAST_SECONDS) return
      const landed = opponent.sinceBurst !== null && opponent.sinceBurst > BLAST_SECONDS * 0.7
      const gone = !opponent.finish && performance.now() - startsAt > GIVE_UP_MS[game]
      if (!landed && !gone) return
      const theirs = opponent.finish ?? { score: 0, time: 0, letters: opponent.letters }
      setResult({
        score: mine.score,
        rank: '',
        target: '',
        quiet: game === 'smash',
        letters: mine.letters,
        duel: { game, them, mine, theirs, saved, outcome: gone ? 'left' : verdict(mine, theirs) },
      })
      goTo('result')
    }

    const countDown = ({ startsAt }: Match) => {
      const left = (startsAt - performance.now()) / 1000
      if (left < VERSUS_HUSH_SECONDS) state.mic?.measureRoom()
      const count = Math.max(1, Math.ceil(left))
      if (count !== state.count) {
        state.count = count
        setCount(count)
      }
      if (left <= 0) goTo('scream')
    }

    const lose = () => {
      closeMic()
      endDuel()
      goTo('offline')
    }

    const meet = (them: string | null, saved: Finish | null, startIn: number) => {
      const { game } = state
      const opponent = new Opponent(saved, game)
      state.match = { game, them, saved: saved !== null, opponent, startsAt: performance.now() + startIn, mine: null }
      state.count = 0
      setVersus({ them, saved: saved !== null })
      setScores({ me: null, them: null })
      scene.current?.theirs?.setLabel(countryTitle(them))
      scene.current?.setDuel(true)
      scene.current?.theirs?.gather()
      speakers.gather()
      vibrate(30)
      goTo('versus')
    }

    const onMessage = (message: ToPage) => {
      const { match, phase } = state
      switch (message.type) {
        case 'waiting':
          return setSavedReady(message.saved)
        case 'matched':
          if (phase === 'search') meet(message.them, message.saved, message.startIn)
          return
        case 'level':
          return match?.opponent.hear(message.level, message.pressure)
        case 'finish':
          if (match) match.opponent.finish = message
          return
        case 'rematch':
          return setTheyWantRematch(true)
        case 'left':
          setConnected(false)
          setTheyWantRematch(false)
          if (phase === 'versus' || (phase === 'search' && state.mode === 'rematch')) {
            // Nobody has screamed yet, so just find someone else.
            state.mode = 'next'
            setMode('next')
            beginSearch()
          } else if (match && !match.opponent.finish) match.startsAt = -Infinity
      }
    }

    const beginSearch = () => {
      if (state.mode === 'next') {
        state.match = null
        setVersus(null)
        scene.current?.setDuel(false)
      }
      // Built here, while nothing much is moving, so the match itself is smooth.
      scene.current?.prepareOpponent(theirTheme)
      state.slow = false
      setSlow(false)
      setSavedReady(false)
      setConnected(true)
      goTo('search')
      state.link ??= new DuelLink(onMessage, () => {
        state.link = null
        setConnected(false)
        if (state.phase !== 'result') lose()
      })
      state.link.send(state.mode === 'rematch' ? { type: 'rematch' } : { type: 'find', game: state.game })
    }

    const scream = (dt: number) => {
      state.tapEnergy = fadeTaps(state.tapEnergy, dt)
      const input = state.quiet ? Math.min(1, state.tapEnergy) : (state.mic?.level() ?? 0)
      state.scream = stepScream(state.scream, dt, input)
      const race = state.match?.game === 'smash' ? state.match : null
      if (race) state.scream.pressure = Math.min(1, state.taps / TAPS_TO_BREAK)
      const { level, letters } = state.scream
      if (letters.length > 0 && state.lettersDrawn === 0) setStarted(true)
      if (letters.length > 0 && !state.match) paintLetters()
      state.lettersDrawn = letters.length
      if (prompt.current) prompt.current.style.fontStretch = `${50 + Math.sqrt(level) * 100}%`

      if (race) {
        const time = (performance.now() - race.startsAt) / 1000
        const over = raceOutcome({ taps: state.taps, time, theirs: race.opponent.finish })
        if (over) return finish(over === 'burst')
      }
      const ending = race ? null : outcome(state.scream)
      state.sinceLevel += dt
      if (state.match && !ending && state.sinceLevel >= LEVEL_EVERY_SECONDS) {
        state.sinceLevel = 0
        state.link?.send({ type: 'level', level, pressure: state.scream.pressure })
      }
      if (ending === 'burst' || (ending && state.match)) finish(ending === 'burst')
      else if (ending === 'heard-nothing') {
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
        if (state.mode === 'quiet') goTo('scream')
        else if (!state.mic && !state.quiet) setWaiting(true)
        else if (state.mode === 'solo') goTo('hush')
        else beginSearch()
      } else if (state.phase === 'hush') {
        // Skip the start, which can still hold the last of the page's own sound.
        if (state.elapsed > 0.3) state.mic?.measureRoom()
        if (state.elapsed >= HUSH_SECONDS) goTo('scream')
      } else if (state.phase === 'search') {
        if (!state.slow && state.elapsed >= SLOW_SEARCH_SECONDS) {
          state.slow = true
          setSlow(true)
        }
      } else if (state.phase === 'versus' && state.match) countDown(state.match)
      else if (state.phase === 'scream') scream(dt)
      else if (state.phase === 'blast') {
        if (state.match) settle(state.match)
        else if (state.elapsed >= BLAST_SECONDS) goTo('result')
      }

      const { match } = state
      if (match && (state.phase === 'scream' || state.phase === 'blast')) followOpponent(dt, match)
      const stage = scene.current
      if (stage) {
        const playing = state.phase === 'scream'
        stage.mine.level = playing ? state.scream.level : 0
        // The loser of a race is left standing there, cracked.
        stage.mine.pressure = playing || match?.game === 'smash' ? state.scream.pressure : 0
        if (stage.theirs) {
          stage.theirs.level = match?.opponent.level ?? 0
          stage.theirs.pressure = match?.opponent.pressure ?? 0
        }
        stage.render(dt)
      }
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
    // Never keep listening in the background, or keep a stranger waiting.
    const onVisibility = () => {
      const { phase } = state
      if (!document.hidden || state.mode === 'quiet') return
      if (phase === 'search' || phase === 'versus' || (phase === 'scream' && state.match)) lose()
      else if (state.quiet) return
      else if (phase === 'gather' || phase === 'hush' || phase === 'scream') {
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
      state.link?.close()
      state.link = null
      scene.current?.dispose()
      scene.current = null
      speakers.dispose()
    }
  }, [closeMic, endDuel, goTo, paintLetters])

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

  const glassIsLoose = phase === 'intro' || phase === 'choose' || phase === 'result'

  const start = (next: Mode, nextGame = game) => {
    const state = live.current
    const alone = next === 'solo' || next === 'quiet'
    const quietly = alone ? next === 'quiet' : nextGame === 'smash'
    const jarIsWhole = !glassIsLoose
    const words = target.trim()
    closeMic()
    const attempt = state.attempt
    if (alone) endDuel()
    state.mode = next
    setMode(next)
    state.game = nextGame
    setGame(nextGame)
    setTheyWantRematch(false)
    state.quiet = quietly
    state.target = words
    state.scream = NEW_SCREAM
    state.tapEnergy = 0
    state.taps = 0
    state.lettersDrawn = 0
    setQuiet(quietly)
    setLeaving(phase)
    setStarted(false)
    setWaiting(false)
    speaker.current?.stop()
    speaker.current?.unlock(!quietly)
    scene.current?.mine.setLabel(words)
    scene.current?.mine.gather()
    goTo('gather')
    if (jarIsWhole) state.elapsed = GATHER_SECONDS
    else speaker.current?.gather()
    if (quietly) return

    const lost = () => {
      if (live.current.attempt !== attempt) return
      closeMic()
      endDuel()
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
        endDuel()
        const denied = error instanceof DOMException && error.name === 'NotAllowedError'
        goTo(denied ? 'blocked' : 'no-mic')
      },
    )
  }

  const goHome = () => {
    closeMic()
    endDuel()
    // The opening page floats over loose glass, so a whole jar has to go.
    if (!glassIsLoose) scene.current?.mine.shatter(0.5)
    goTo('intro')
  }

  const shareResult = () => {
    if (!result) return
    share(result, picture.current).catch((error: unknown) => console.error('Could not share', error))
  }

  const smash = () => {
    live.current.tapEnergy += TAP_KICK
    live.current.taps++
    scene.current?.mine.nudge()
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
  const hasProblem = ['blocked', 'no-mic', 'heard-nothing', 'offline'].includes(phase)
  /** A jar that never broke is still standing where the result is written. */
  const unbroken = result?.duel?.game === 'smash' ? result.score < BROKEN : result?.score === 0
  const jarBehindWords = phase === 'result' && unbroken
  /** What a problem screen goes back to. */
  const alone = mode === 'solo' || mode === 'quiet'
  const retry = () => start(alone ? 'solo' : 'next')
  const smashInstead = () => (alone ? start('quiet') : start('next', 'smash'))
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
        style={{ opacity: hasProblem ? 0.2 : jarBehindWords ? 0.35 : 1 }}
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
              start('solo')
            }}
          >
            <div className="mt-6 sm:mt-8">
              <TargetField value={target} onChange={setTarget} />
            </div>
            <div className="mt-6 flex flex-wrap items-center gap-x-7 gap-y-2 text-lg">
              <button type="submit" className="lid-button">
                Start
              </button>
              <button type="button" className="ring-button" onClick={() => goTo('choose')}>
                Play a stranger
              </button>
              <button type="button" className="text-button" onClick={() => start('quiet')}>
                Can’t scream right now?
              </button>
            </div>
          </form>
          <p className="mt-5 max-w-xl text-base text-pretty text-cream/85">
            Your voice never leaves this device. The mic only measures how loud you are. With a
            stranger, your country and how loud or fast you are get sent, and may be replayed to
            someone later.
          </p>
        </Panel>
      )}

      {shows('choose') && (
        <Choose
          leaving={phase === 'gather'}
          onChoose={(choice) => start('next', choice)}
          onBack={() => goTo('intro')}
        />
      )}

      {(phase === 'gather' || phase === 'hush' || phase === 'versus' || phase === 'scream') && (
        <div
          className="pointer-events-none absolute inset-x-0 top-[max(1.5rem,env(safe-area-inset-top))] px-6 text-center"
          aria-live="polite"
        >
          {phase === 'gather' && waiting && (
            <p className="text-2xl font-bold text-balance">Allow your mic so the jar can hear you</p>
          )}
          {phase === 'versus' && count > 0 && (
            <>
              <p className="text-xl font-extrabold sm:text-2xl">
                {count > 2 || quiet ? `Get ready to ${game}` : 'Shh…'}
              </p>
              <p className="shout mt-2 text-[min(24vw,15dvh)] text-lid">{count}</p>
            </>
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

      {shows('result') && result?.duel && (
        <DuelResultPanel
          result={result}
          leaving={phase === 'gather'}
          canRematch={connected && !result.duel.saved && result.duel.outcome !== 'left'}
          theyWantRematch={theyWantRematch}
          onRematch={() => start('rematch')}
          onNext={() => start('next')}
          onShare={shareResult}
          onHome={goHome}
        />
      )}

      {shows('result') && result && !result.duel && (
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
            <button type="button" className="lid-button" onClick={() => start(result.quiet ? 'quiet' : 'solo')}>
              Go again
            </button>
            <button type="button" className="text-button" onClick={shareResult}>
              Share my scream
            </button>
            <button type="button" className="text-button" onClick={goHome}>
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
          onAction={retry}
          onSmash={smashInstead}
        />
      )}
      {phase === 'no-mic' && (
        <Problem
          title="No mic found"
          text="Plug one in, or close any other app that is using it."
          action="Try again"
          onAction={retry}
          onSmash={smashInstead}
        />
      )}
      {phase === 'heard-nothing' && (
        <Problem
          title="Not a peep"
          text="The jar didn’t hear a scream. Get closer to your mic and let it out."
          action="Try again"
          onAction={retry}
          onSmash={smashInstead}
        />
      )}

      {phase === 'offline' && (
        <Problem
          title="Lost the connection"
          text="The match ended early. Check your internet, and keep this page open while you play."
          action="Find someone new"
          onAction={retry}
          onSmash={smashInstead}
        />
      )}

      {phase === 'search' && (
        <Search
          game={game}
          rematch={mode === 'rematch'}
          slow={slow}
          savedReady={savedReady}
          onSaved={() => live.current.link?.send({ type: 'saved' })}
          onNext={() => start('next')}
          onCancel={goHome}
        />
      )}
      {versus && (phase === 'versus' || phase === 'scream' || phase === 'blast') && (
        <Names
          you={{ name: 'You', score: scores.me }}
          them={{
            name: countryTitle(versus.them),
            note: versus.saved ? 'Recorded earlier' : undefined,
            score: scores.them,
          }}
        />
      )}

      {glassIsLoose && (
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
