# Kestrel Strike

A browser fighter-jet game. Everything (terrain, city, jets, textures, sound) is generated in code; there are no asset files except small preview pictures of the maps.

## Play

**Play online: https://nishvan777.github.io/Kestrel-Strike/** (Chrome or Edge on a computer, or a recent phone held sideways).

To play offline, run `npm install` and `npm run build`, then open `dist/index.html`. It is one self-contained file and needs no server or internet connection.

## Levels and saving

There are 100 levels in ten chapters, with eight kinds of goal and three stars each. Clearing a level opens the next one. Every level is on a different map from the one before it, and each of the six maps has four areas with their own land and town, so there are 24 places. **Maps** is a separate area: pick any of the six maps and fly freely, dogfight, race through rings or hold out against endless waves, with records kept per map. There is also a branching story mission.

Progress is kept in the browser (`localStorage`, key `kestrel`): cleared levels, stars, best scores, settings, and a checkpoint at every wave, ring or story stage that the **Continue** button returns to. Guests keep it on that device and browser only.

**Accounts (optional).** Signing in with Google or an email address copies the progress to Firebase, so it follows the player to other devices. Progress from several devices is merged: no star or score is lost. The code is in `src/core/account.js` and `src/core/progress.js`; `firestore.rules` holds the access rules and must be published in the Firebase console (Firestore Database, Rules) after any change.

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
| Ridged fractal terrain with water erosion | `src/world/terrain.js` |
| Procedural foliage | `src/world/foliage.js` |
| Particle simulation (GPU) | `src/fx/particles.js` |
| Procedural city | `src/world/city.js`, building shapes in `src/world/forms.js` and `src/world/kit.js` |
| Ships, traffic, gulls | `src/world/life.js` |
| Day and night | `src/world/sky.js` |
| Wreckage and debris | `src/fx/debris.js` |
| Ocean spectrum (JONSWAP + FFT), screen-space reflections | `src/world/ocean.js` |
| Ray-marched vapor and afterburner | `src/fx/vapor.js` |
| Volumetric clouds | `src/world/clouds.js` |
| God rays, cloud beams, heat haze, bloom, anamorphic lens | `src/post/pipeline.js` |
| Flight, AI, weapons, camera | `src/game/craft.js`, `src/game/game.js` |
| Sea dive (hide under water) | `src/game/game.js` (`dive`, `swim`), `src/core/glsl.js` (`seaView`) |
| Combat guide, HUD | `src/game/hud.js` |
| Touch controls | `src/game/touch.js` |
| Branching mission | `src/game/story.js` |
| The 100 levels, their goals and difficulty | `src/game/levels.js` |
| The maps: settings, land shapes, preview pictures | `src/world/maps.js`, `src/world/relief.js`, `src/ui/previews.js` |
| Settings screen | `src/ui/settings.js` |
| Sound engine, and how each sound is built | `src/game/audio.js`, `src/game/samples.js` |
| Snow, ash, leaves, petals and sand | `src/fx/fall.js` |

## Branches

`main` holds releases, `develop` integrates, and each area was built on its own branch:
`feature/world`, `feature/rendering`, `feature/aircraft`, `feature/gameplay`, `feature/sea-dive`, `feature/living-world`, `feature/deploy`, `feature/fly`, `feature/mobile`, `feature/levels`, `feature/graphics-2`, `feature/login`, `feature/maps`, `feature/graphics-3`, `feature/sound`, `feature/settings`, `feature/map-variety`.
