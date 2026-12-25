import type { ReactNode } from 'react'

/** Words in the lower left, over the drifting glass. */
export function Panel({ leaving = false, children }: { leaving?: boolean; children: ReactNode }) {
  return (
    <div
      inert={leaving}
      className="pointer-events-none absolute inset-x-0 bottom-0 transition-opacity duration-500"
      style={{ opacity: leaving ? 0 : 1 }}
    >
      <div className="ground pointer-events-none absolute inset-x-0 -top-40 bottom-0" />
      <div className="relative px-6 pb-[max(1.75rem,env(safe-area-inset-bottom))] *:pointer-events-auto sm:px-12 sm:pb-10">
        {children}
      </div>
    </div>
  )
}

type TargetFieldProps = { value: string; onChange: (value: string) => void }

/** What the scream is about. It gets printed on the jar's label. */
export function TargetField({ value, onChange }: TargetFieldProps) {
  return (
    <label className="flex max-w-xl flex-wrap items-baseline gap-x-3 text-xl sm:text-2xl">
      <span className="shrink-0">I’m screaming at</span>
      <input
        value={value}
        maxLength={24}
        placeholder="Mondays, my printer…"
        autoComplete="off"
        enterKeyHint="go"
        className="min-w-0 flex-1 basis-52 border-b-2 border-cream/50 bg-transparent py-1 font-extrabold outline-none placeholder:font-medium placeholder:text-cream/60 focus:border-lid"
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  )
}

type ProblemProps = {
  title: string
  text: string
  action: string
  onAction: () => void
  onSmash: () => void
}

/** The scream can't go ahead: says why, and offers two ways on. */
export function Problem({ title, text, action, onAction, onSmash }: ProblemProps) {
  return (
    <Panel>
      <div role="alert">
        <h2 className="shout text-4xl text-balance sm:text-6xl">{title}</h2>
        <p className="mt-4 max-w-lg text-lg text-pretty">{text}</p>
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-x-7 gap-y-3 text-lg">
        <button type="button" autoFocus className="lid-button" onClick={onAction}>
          {action}
        </button>
        <button type="button" className="text-button" onClick={onSmash}>
          Smash it quietly
        </button>
      </div>
    </Panel>
  )
}

/** Covers the page in quiet mode: every tap or key press hits the jar. */
export function SmashSurface({ onSmash }: { onSmash: () => void }) {
  return (
    <button
      type="button"
      autoFocus
      aria-label="Smash the jar. Tap again and again."
      className="absolute inset-0 cursor-pointer touch-none outline-none select-none"
      style={{ WebkitTouchCallout: 'none' }}
      onPointerDown={onSmash}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.key !== ' ' && event.key !== 'Enter') return
        event.preventDefault()
        if (!event.repeat) onSmash()
      }}
    />
  )
}
