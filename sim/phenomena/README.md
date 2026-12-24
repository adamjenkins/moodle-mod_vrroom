# Phenomena (`vrroomsim_phenomena`)

Exhibits one can stop, slow down and open. Each phenomenon has a description (`phenomena/<name>.json`), a model
(`amd/src/<name>/model.js`: all the numbers, no 3D) and a scene (`amd/src/<name>/scene.js`: draws what the model says).

- `model.js` exports `PARAMS`, `rate(v)` (cycles a second), `moments(v)` (`{id: share of the cycle}`), `state(turn, v)`,
  `measure(state, v)`, and optionally `real(v)` (how many seconds a cycle takes in reality), `limit(next, before, how)` and
  `rebase(turn, before, next)`.
- `scene.js` exports `create(THREE, {parent, kit, words})`, which returns (or promises) `{nodes, tags, draw(state, v, how), handles,
  dispose()}`.
- `measure()` may give `null` for an output with `"optional": true` in the description: there is no such value now. The readout
  is not shown then.
- What one sees follows from the turn and the settings alone: no clock, no random numbers, nothing carried from frame to frame.
- What is cut open must be a closed shape. What is no part of the thing (a handle, an arrow) has `userData.plain = true`.
- Tests: `tests/js/phenomena_all.test.mjs` runs over every phenomenon, `tests/js/phenomena_<name>.test.mjs` has its facts.
