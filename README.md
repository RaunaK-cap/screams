# Scream Jar

Scream into your mic until a glass jar explodes. The louder you are, the bigger
the blast. Can't scream? Smash it quietly by tapping or hammering the space bar.

The mic only measures loudness, on the device. Nothing is recorded, saved or sent.
Only the last colour theme is kept, in `localStorage`.

```sh
bun install
bun dev        # start the dev server
bun run test   # logic tests
bun run build  # type-check and build to dist/
```

Browsers only allow the mic on `https://` or `localhost`.

| Path | What it holds |
| --- | --- |
| `src/App.tsx` | Phases of a session and the frame loop |
| `src/components.tsx` | Panels, target field, smash surface |
| `src/lib/` | Scream rules and score, lettering, share picture, colour themes |
| `src/scene/` | Three.js jar, shaders, label |
| `src/audio/` | Mic meter and generated sounds |
