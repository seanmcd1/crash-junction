# Crash Junction: notes for Claude Code

Single-file Three.js game (`index.html`), deployed by GitHub Pages and embedded in a Notion page.
Changes come from cards on the Notion build board, picked up by the "Crash Junction Builder" Notion agent.

## Shape of the code
- `TYPES`: vehicle definitions (size, mass, $ value, crash-meter fill). Add new vehicles here.
- `buildModel()`: low-poly car meshes. Bodies are deformable (`dent()`), so keep body geometry segmented.
- `LANES` / `updateTraffic()`: traffic AI on the main road (axis z) and cross road (axis x), with signals.
- `collide()` / `integrateFree()` / `walls()`: custom 2D impulse physics with fake vertical tumbling.
- `involve()`: the scoring moment. Every newly wrecked car calls it, which drives popups, chains, multiplier and the Crashbreaker meter.
- `explode()`: Crashbreaker and tanker blasts.
- State machine: `title → rev → drive → crash → results`.
- Particles: `sparks`, `fire`, `smoke` (point sprites), `debris` (instanced boxes), `carGlows`/`staticGlows` (one draw call each).

## Rules
- Mobile first: keep draw calls low, reuse pools, no new post-processing, cap particle counts with the `LOW` flag.
- Controls stay one-finger: hold to rev, drag to steer or aftertouch, tap the Crashbreaker button.
- Keep the `checkVersion()` polling block intact. It's how the Notion embed refreshes itself after each deploy.
- Keep the leaderboard storage key, `GLOBAL_LB_URL` and `SCORE_URL` unless asked. The results screen shows the combined top 10 from the `scores` branch.
- Every build bumps `version.json` (`version`, `title`, `builtAt`) in the same commit as the change. That bump is what makes the embed reload.
- Never commit JavaScript that doesn't parse. One syntax error blanks the whole game.
