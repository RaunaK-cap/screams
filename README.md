# Scream Jar

Scream into your mic until a glass jar explodes. The louder you are, the bigger
the blast. Can't scream? Smash it quietly by tapping or hammering the space bar.
Or play a stranger: two people anywhere in the world and one countdown. Pick **Scream**
(louder one wins) or **Smash** (first to tap their jar to pieces wins, no mic).

The mic only measures loudness, on the device. The voice is never recorded or sent.
Alone, nothing leaves the device. With a stranger, loudness or tapping numbers and a
country code go through the server, and the last 200 turns of each game are kept so that people can
play against one when nobody is online. Theme and dark mode are kept in `localStorage`.

```sh
bun install
bun dev        # start the dev server
bun run test   # logic tests
bun run build  # type-check and build
bun run deploy # publish to Cloudflare
```

Browsers only allow the mic on `https://` or `localhost`.

| Path | What it holds |
| --- | --- |
| `src/App.tsx` | Phases of a session and the frame loop |
| `src/components.tsx` | Panels, target field, smash surface |
| `src/lib/` | Scream and race rules, score, lettering, share picture, colour themes |
| `src/scene/` | Three.js jar, shaders, label |
| `src/audio/` | Mic meter and generated sounds |
| `worker/` | Matchmaking server: a Cloudflare Worker and one Durable Object |

To try a match on one computer, open the page in two windows side by side. A hidden
tab stops listening and leaves the match.
