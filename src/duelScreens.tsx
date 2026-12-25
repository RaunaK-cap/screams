import { Panel } from './components'
import { countryTitle, someoneIn } from './lib/country'
import type { Game } from './lib/protocol'
import { type Result, smashed } from './lib/share'

const GAMES: { game: Game; name: string; rule: string; needs: string }[] = [
  { game: 'scream', name: 'Scream', rule: 'The louder one wins.', needs: 'Needs your mic' },
  { game: 'smash', name: 'Smash', rule: 'Tap fast. First to break their jar wins.', needs: 'No sound needed' },
]

type ChooseProps = { leaving: boolean; onChoose: (game: Game) => void; onBack: () => void }

/** How to take on a stranger. */
export function Choose({ leaving, onChoose, onBack }: ChooseProps) {
  return (
    <Panel leaving={leaving}>
      <h2 className="shout text-4xl text-balance sm:text-6xl">Pick your fight</h2>
      <div className="mt-6 grid max-w-3xl gap-4 sm:grid-cols-2">
        {GAMES.map(({ game, name, rule, needs }) => (
          <button key={game} type="button" className="lid-button flex flex-col items-start text-left" onClick={() => onChoose(game)}>
            <span className="shout block text-3xl sm:text-4xl">{name}</span>
            <span className="mt-2 block text-lg leading-snug font-bold">{rule}</span>
            <span className="block text-base font-medium">{needs}</span>
          </button>
        ))}
      </div>
      <button type="button" className="text-button mt-3 text-lg" onClick={onBack}>
        Back
      </button>
    </Panel>
  )
}

type SearchProps = {
  game: Game
  /** Waiting for the same person again, not a new one. */
  rematch: boolean
  /** It has been a while, so offer something else. */
  slow: boolean
  savedReady: boolean
  onSaved: () => void
  onNext: () => void
  onCancel: () => void
}

export function Search({ game, rematch, slow, savedReady, onSaved, onNext, onCancel }: SearchProps) {
  return (
    <Panel>
      <div role="status">
        <h2 className="shout text-4xl text-balance sm:text-6xl">
          {rematch ? 'Waiting for them' : 'Finding someone'}
        </h2>
        <p className="mt-4 max-w-lg text-lg text-pretty">
          {rematch && 'They need to say yes to a rematch.'}
          {!rematch && !slow && 'Anyone, anywhere in the world.'}
          {!rematch && slow && savedReady && `It’s quiet right now. You can take on a ${game} someone left earlier.`}
          {!rematch && slow && !savedReady && 'Nobody else is here yet. Keep this open and the next person is yours.'}
        </p>
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-x-7 gap-y-3 text-lg">
        {rematch && (
          <button type="button" className="lid-button" onClick={onNext}>
            Find someone else
          </button>
        )}
        {!rematch && slow && savedReady && (
          <button type="button" className="lid-button" onClick={onSaved}>
            Take on a saved {game}
          </button>
        )}
        <button type="button" className="text-button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </Panel>
  )
}

type Side = { name: string; note?: string; score: string | null }

/** Who is who, under the two jars, with each score as it lands. */
export function Names({ you, them }: { you: Side; them: Side }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[74%] grid landscape:top-[79%] grid-cols-2 text-center">
      {[you, them].map(({ name, note, score }, i) => (
        <div key={i} className="px-3">
          <p className="text-xl leading-tight font-extrabold text-balance sm:text-[min(1.875rem,5dvh)]">{name}</p>
          {note && <p className="text-sm sm:text-base">{note}</p>}
          {score !== null && <p className="shout mt-2 text-4xl text-lid sm:text-[min(4.5rem,9dvh)]">{score}</p>}
        </div>
      ))}
    </div>
  )
}

type DuelResultProps = {
  result: Result
  leaving: boolean
  /** Still connected to the same live person. */
  canRematch: boolean
  theyWantRematch: boolean
  onRematch: () => void
  onNext: () => void
  onShare: () => void
  onHome: () => void
}

export function DuelResultPanel({
  result,
  leaving,
  canRematch,
  theyWantRematch,
  onRematch,
  onNext,
  onShare,
  onHome,
}: DuelResultProps) {
  const duel = result.duel!
  const { game, mine, theirs, outcome } = duel
  const title = { win: 'You win', lose: `${countryTitle(duel.them)} wins`, draw: 'Dead even', left: 'They ran off' }
  const tied = game === 'scream' && mine.score === theirs.score
  return (
    <Panel leaving={leaving}>
      <div role="status">
        <h2 className="shout text-[min(11vw,6.5rem,17dvh)] text-balance text-lid">{title[outcome]}</h2>
        {outcome === 'left' ? (
          <p className="mt-4 text-xl">
            You scared off {someoneIn(duel.them)}.{' '}
            {game === 'scream' ? `Your scream power was ${mine.score}.` : `You: ${smashed(mine)}.`}
          </p>
        ) : (
          <>
            <p className="mt-4 text-2xl font-extrabold sm:text-4xl">
              {game === 'scream' ? (
                `You ${mine.score}, ${countryTitle(duel.them)} ${theirs.score}`
              ) : (
                <>
                  <span className="inline-block">You: {smashed(mine)}.</span>{' '}
                  <span className="inline-block">
                    {countryTitle(duel.them)}: {smashed(theirs)}.
                  </span>
                </>
              )}
            </p>
            {tied && outcome === 'win' && <p className="mt-1 text-lg">Same score, but your jar blew first.</p>}
            {tied && outcome === 'lose' && <p className="mt-1 text-lg">Same score, but their jar blew first.</p>}
          </>
        )}
        {theyWantRematch && <p className="mt-3 text-lg font-extrabold">They want a rematch.</p>}
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3 text-lg">
        {canRematch && (
          <button type="button" className="lid-button" onClick={onRematch}>
            Rematch
          </button>
        )}
        <button type="button" className={canRematch ? 'ring-button' : 'lid-button'} onClick={onNext}>
          Next stranger
        </button>
        <button type="button" className="text-button" onClick={onShare}>
          Share the result
        </button>
        <button type="button" className="text-button" onClick={onHome}>
          Start over
        </button>
      </div>
    </Panel>
  )
}
