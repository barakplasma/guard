# Task 2 report: browser MiniZinc worker

## Delivered files and decisions

- `src/minizinc/protocol.js` defines the closed run/message shapes, a reducer
  keyed by `runId`, and a 256 KiB retained-event cap. `sourceChanged` advances
  the revision and clears output; stale worker messages are ignored.
- `src/minizinc/run.js` retains Task 1's direct `runProject` contract, adds
  event forwarding for the worker, and exposes `createBrowserRunner()`. Stop
  terminates the worker; successful runs reuse one idle, lazily-created worker.
- `src/minizinc/worker.js` validates each received run again, lazily initialises
  MiniZinc with the packaged worker/WASM/data assets on its first run, writes
  only validated virtual project files through the MiniZinc `Model`, and sends
  structured events plus a final result event.
- `vite.config.js` gives the worker an explicit production entry (Task 3 does
  not yet import the runner), precaches `.wasm` and `.data`, and raises the
  Workbox cache limit above the 18 MiB WASM asset.
- `tests/minizinc.worker.test.js` was written RED first for source invalidation
  and stale-run rejection, then extended to exercise a validated runner message.
- `tests/minizinc-runtime.e2e.mjs` is deliberately RED until Task 3 creates
  `#/solver-lab` and its `lab-run`, `lab-status`, and `lab-result` controls.

## TDD evidence

- RED: `node --test tests/minizinc.worker.test.js` failed with
  `ERR_MODULE_NOT_FOUND` for `src/minizinc/protocol.js`.
- RED: after the protocol reducer was green, the runner test failed because
  `run.js` did not export `createBrowserRunner`.
- GREEN: `node --test tests/minizinc.worker.test.js` passes.
- Runtime RED: `node tests/minizinc-runtime.e2e.mjs` targets the not-yet-owned
  Lab route and is retained for Task 3; no Lab route or target test IDs are
  present in this task's source tree.

## Final verification

- `npm test` — 42 passing tests.
- `npm run lint` — clean.
- `npm run build` — succeeds; output includes `minizinc-runner-*.js`,
  `minizinc-*.wasm` (18.85 MB), and `minizinc-*.data` (525 KB); PWA precache
  contains 15 entries / 19.99 MB.

## Commit

`feat: run MiniZinc projects in a browser worker` (the final SHA is supplied
in the task handoff; recording it here would change it during the report amend).

## Concerns / follow-up

- The actual browser-WASM assertion remains intentionally failing pending Task
  3's Lab UI. It must be run against a fresh preview session after that route
  is added.
- The production build contains a worker entry before the UI imports it so
  offline precaching is testable now; Task 3 should not add a second runtime or
  initialise MiniZinc at app load.

## Fix round 1: runner lifecycle and deferred browser assertion

- `createBrowserRunner()` now keeps its successful idle worker. A run replaces
  only an active run; Stop, a worker error, or a fatal worker message terminates
  and discards it before a later run creates a replacement.
- Added regressions for two successful runs using one worker, idle Stop
  terminating it, and an oversized structured event setting `eventsTruncated`
  without retaining bytes.
- The deferred real-WASM test now waits for both `SUCCESS` and the final
  `"goodNight":true` result, so visibility while a run is still active cannot
  satisfy it.
- RED: `node --test tests/minizinc.worker.test.js` waited for the second run
  because the old runner created worker 2 while the first worker received the
  test result; the command was stopped by its 30-second command timeout.
- GREEN: `node --test tests/minizinc.worker.test.js` passes after retaining the
  idle worker.
- Final: `npm test` (42 pass), `npm run lint` (clean), and `npm run build`
  (WASM/data/worker output plus 15-entry precache) all pass.
- Fix commit: recorded in the task handoff; it amends only Task 2 files and
  this report.
