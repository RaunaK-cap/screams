# Scream Jar: plan

Status: v1 and "play a stranger" (scream or smash) are built. See "To check on real devices" before launch.

## Screens

1. **Open.** Glass dust drifts across the page. Title, one line of text, **Start**.
   Under it: "Your mic is only measured on this device. Never recorded, saved or sent."
   A smaller "Can't scream right now?" button starts quiet mode.
2. **Gather (about 3 s).** Dust flies together into a whole jar. The browser asks for the mic.
   Once allowed, "Shh..." measures the room for about 1.5 s.
3. **Scream (up to 10 s).** "SCREAM!" The jar fills with pressure as the user screams.
   It bursts when full, or when the time runs out if they made any real noise.
   If they stayed silent, the jar wobbles and offers another try or quiet mode.
4. **Blast (about 4 s).** The jar explodes and the glass scatters across the whole page.
5. **Result.** Score, rank, **Share**, **Go again**. The dust keeps drifting behind it.
   Go again gathers the same dust back into a new jar.

## The jar

Clear, thick glass with a metal lid, bright rim light and glowing mist inside in the theme colours.
The glass is a shader, not real refraction, to stay smooth on phones.

| Sound | Jar |
| --- | --- |
| Quiet | Mist swirls, small tremble, pressure barely rises |
| Medium | Jar rattles, lid jumps, hairline cracks spread and glow |
| Very loud | Violent shaking, big cracks, light leaking out, lid about to go |

## Blast size

- Small: jar cracks open, pieces tumble out.
- Medium: full shatter, shards cross the page.
- Huge: lid shoots at the camera, shards fly past, shockwave ring, short slow motion.

One soft bloom, never a strobe. Reduced motion: no shake, no slow motion, a fade instead of flying shards.

## Score

0 to 100 "scream power", from peak loudness, average loudness and how long it was held.
It is not shown as decibels, because phones cannot measure those reliably.

| Score | Rank |
| --- | --- |
| 0-19 | Polite Cough |
| 20-39 | Annoyed Goose |
| 40-59 | Monday Morning |
| 60-79 | Car Alarm |
| 80-94 | Banshee |
| 95-100 | Glass Ceiling Breaker |

Share makes a picture (score, rank, broken jar, site link) on the device. Phones open the share sheet;
laptops download the picture and open a ready-written X post.

## When the mic is not available

- **Blocked:** short steps to turn it on, "Try again", and quiet mode.
- **No mic, or it stops working:** go to quiet mode with one line saying why.
- **App browser (such as X) refuses the mic:** "Open in your browser", copy link, and quiet mode.
- **Quiet mode:** mash the screen or Space to fill the jar. Same blast, own rank: "Silent but Violent".

## Sound and mic

- Ask for the mic with echo cancellation, noise suppression and auto gain off. iPhones may ignore this.
- Measure loudness above the room's own noise, on a curve, so weak mics can still reach the top.
- The page is silent while listening. The mic is turned off just before the blast sound plays.
  This prevents feedback, and the mic light goes off.
- iPhone audio session: `play-and-record` while listening, then `playback` for the blast.
- Blast sounds are rendered to buffers ahead of time, with latencyHint 0.15 and tones above 400 Hz for phones.

## Reused from Exhale (copied, never edited there)

- `scene/shards.ts` and the shard shader: scatter, drift, gather back
- `lib/themes.ts`: random theme that differs on each refresh
- `audio/render.ts`: buffer rendering, noise, chimes
- `audio/soundscape.ts`: latency setting, wake and pause handling
- `scene/scene.ts`: scattered, gathering and whole states, pixel ratio cap, reduced motion
- `App.tsx` and `components.tsx`: phase loop, title card, pill button

New: jar model, cracks, glass shader, mic meter, scoring, share picture, quiet mode.

## v1

Everything above.

## Later

Saved video clip, X link preview, invite a friend by link, rare jars.

## To check on real devices

- iPhone: blast volume after the mic is turned off, and in silent mode
- iPhone and Android: screen recording with the microphone on while the page uses the mic
- Links opened inside the X app
- Loudness curve on at least one iPhone, one Android and one laptop

## Research

- `play-and-record` is the session type for pages that play and record: https://developer.mozilla.org/en-US/docs/Web/API/Audio_Session_API
- iPhone web audio gets quieter while the mic is on: https://bugs.webkit.org/show_bug.cgi?id=236219 and https://bugs.webkit.org/show_bug.cgi?id=218012
- It can stay degraded after the mic closes; one developer fixes it by switching the session type to `playback`: https://bugs.webkit.org/show_bug.cgi?id=282939
- Reports of iPhones ignoring mic processing settings: https://bugs.webkit.org/show_bug.cgi?id=179411
- Reports of mic failing in app browsers: https://developer.apple.com/forums/thread/699479
- Nothing found confirming how the X app behaves today.
