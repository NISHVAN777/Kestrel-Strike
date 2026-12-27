# Kestrel Strike

A browser fighter-jet game. Everything (terrain, city, jets, textures, sound) is generated in code; there are no asset files.

## Play

**Play online: https://nishvan777.github.io/Kestrel-Strike/** (Chrome or Edge on a computer, or a recent phone held sideways).

To play offline, run `npm install` and `npm run build`, then open `dist/index.html`. It is one self-contained file and needs no server or internet connection.

## Develop

    npm install
    npm run dev      # http://localhost:5178
    npm run build    # writes dist/index.html
    npm run preview  # http://localhost:5179

Add `#debug` to the URL of a build to expose `window.__game` for testing.

## Deploy

- **GitHub Pages:** every push to `main` is built and published by `.github/workflows/deploy.yml`.
- **Fly.io (optional):** `fly.toml`, `Dockerfile` and `nginx.conf` are ready. In the Fly.io dashboard choose to launch an app from GitHub and pick this repository, or run `fly launch --copy-config` here. Fly.io may charge for usage.

## Where things are

| Feature | File |
| --- | --- |
| PBR materials and jet | `src/aircraft/model.js`, `src/aircraft/paint.js` |
| Ridged fractal terrain | `src/world/terrain.js` |
| Procedural foliage | `src/world/foliage.js` |
| Particle simulation (GPU) | `src/fx/particles.js` |
| Procedural city | `src/world/city.js`, building shapes in `src/world/forms.js` and `src/world/kit.js` |
| Ships, traffic, gulls | `src/world/life.js` |
| Day and night | `src/world/sky.js` |
| Wreckage and debris | `src/fx/debris.js` |
| Ocean spectrum (JONSWAP + FFT), screen-space reflections | `src/world/ocean.js` |
| Ray-marched vapor and afterburner | `src/fx/vapor.js` |
| Volumetric clouds | `src/world/clouds.js` |
| God rays, bloom, anamorphic lens | `src/post/pipeline.js` |
| Flight, AI, weapons, camera | `src/game/craft.js`, `src/game/game.js` |
| Sea dive (hide under water) | `src/game/game.js` (`dive`, `swim`), `src/core/glsl.js` (`seaView`) |
| Combat guide, HUD | `src/game/hud.js` |
| Touch controls | `src/game/touch.js` |
| Branching mission | `src/game/story.js` |

## Branches

`main` holds releases, `develop` integrates, and each area was built on its own branch:
`feature/world`, `feature/rendering`, `feature/aircraft`, `feature/gameplay`, `feature/sea-dive`, `feature/living-world`, `feature/deploy`, `feature/fly`, `feature/mobile`.
