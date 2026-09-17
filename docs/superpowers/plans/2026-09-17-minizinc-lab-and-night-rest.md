# MiniZinc Lab and Night-Rest Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Provide a directly executable MiniZinc night-rest model and a browser-only Lab for editing, running, and asserting MiniZinc programs without Node or a rebuild.

**Architecture:** `src/minizinc/` owns virtual-project validation, worker protocol, structured MiniZinc events, direct examples, and Lab persistence. The Lab route is outside `PlanContext`; custom models cannot create or mutate production schedules.

**Tech Stack:** React, Material UI, Vite, MiniZinc JavaScript/WASM, Node test runner, Playwright.

**Spec:** `docs/superpowers/specs/2026-09-17-minizinc-lab-and-night-rest-design.md`

## Global Constraints

- Default night is 20:00–11:00 and remains configurable.
- `goodNight` means >=480 available off-duty minutes, <=1 non-sleepable awake episode, longest episode <=120 minutes.
- On-call/sleepable duty counts as rest; unavailability does not; rest never creates a grid boundary.
- Lab source is outside schedule fragments and cannot mutate plans, pins, history, or exports.
- Only virtual `.mzn` files and bundled includes; no URL imports or JavaScript plugins.
- Use current MUI/mobile conventions and capture fresh-browser evidence.

## File structure

| Path | Responsibility |
|---|---|
| `src/minizinc/project.js` | Versioned project validation, limits, import/export. |
| `src/minizinc/protocol.js` | Validated worker messages. |
| `src/minizinc/worker.js` | One lazy WASM worker using virtual files. |
| `src/minizinc/run.js` | Structured event reduction and runner lifecycle. |
| `src/minizinc/examples/nightRest.js` | MiniZinc rest model and semantic cases. |
| `src/minizinc/labStore.js` | Browser-local project drafts. |
| `src/pages/MiniZincLabPage.jsx` | Program/Input/Result/Tests Lab. |
| `tests/minizinc.*.test.js` | Unit/direct-model/protocol tests. |
| `tests/minizinc-runtime.e2e.mjs` | Real WASM and phone evidence. |

---

## Task 1: Validate projects and directly test the night-rest model

**Files:** Create `src/minizinc/project.js`, `src/minizinc/run.js`, `src/minizinc/examples/nightRest.js`, `tests/minizinc.project.test.js`, `tests/minizinc.night-rest.test.js`; modify `package.json` and lockfile.

**Interfaces:** Produce `parseProject(value)`, `exportProject(project)`, `runProject(project, input, options)`, `nightRestProject`, and `nightRestCases`.

- [ ] **Step 1: Write the failing project-boundary test.**

```js
test('rejects external includes and oversized source', () => {
  assert.throws(() => parseProject({ entry: 'main.mzn', files: { 'main.mzn': 'include "https://bad";' } }), /include/i);
  assert.throws(() => parseProject({ entry: 'main.mzn', files: { 'main.mzn': 'x'.repeat(MAX_SOURCE_BYTES + 1) } }), /size/i);
});
```

- [ ] **Step 2: Verify RED.** Run `node --test tests/minizinc.project.test.js`. Expected: FAIL because `project.js` is absent.

- [ ] **Step 3: Implement `parseProject`.** Require schema version, entry file, nonempty relative `.mzn` file map, JSON/DZN input, test cases, and bundled solver setting. Reject URLs, absolute paths, `..`, invalid source/input, and files above `MAX_SOURCE_BYTES = 256 * 1024`. Validate before persistence or worker transfer. `exportProject` returns JSON containing the schema version and validated fields.

- [ ] **Step 4: Verify GREEN.** Run `node --test tests/minizinc.project.test.js && npm run lint`. Expected: PASS.

- [ ] **Step 5: Write failing direct-model tests.** Iterate `nightRestCases`, run the real MiniZinc project, assert the expected final status and only selected semantic JSON fields. Include: 4h/1h/4h; 4h/2h/4h; 121-minute duty; two duties; adjacent different missions; sleepable on-call; eight-hour window with duty; split driver rest; pinned long shift; off-grid 30-minute duty; syntax error; contradiction.

- [ ] **Step 6: Verify RED.** Run `node --test tests/minizinc.night-rest.test.js`. Expected: FAIL because runner/model exports are absent.

- [ ] **Step 7: Implement the fixture and direct runner.** The model accepts precomputed segments with minutes, availability, mission id, and `sleepable`; it emits `totalRestMinutes`, `awakeEpisodeCount`, `maxAwakeEpisodeMinutes`, `wakeUpCount`, and `goodNight`. Derive awake starts only after sleepable/off-duty time, so adjacent different missions are one episode and on-call is rest. Clip to night bounds before model input. Add pinned `minizinc` as a regular dependency. `runProject` consumes JSON-stream solution/status/error events, never human-output regexes, and returns only `SUCCESS`, `UNSATISFIABLE`, `ERROR`, `UNKNOWN`, or `CANCELLED`.

- [ ] **Step 8: Verify GREEN and commit.** Run `node --test tests/minizinc.night-rest.test.js && npm test && npm run lint`; expect PASS. Commit: `git add package.json package-lock.json src/minizinc tests/minizinc.project.test.js tests/minizinc.night-rest.test.js && git commit -m "feat: add directly tested MiniZinc night-rest model"`.

## Task 2: Run validated projects in a real browser WASM worker

**Files:** Create `src/minizinc/protocol.js`, `src/minizinc/worker.js`, `tests/minizinc.worker.test.js`, `tests/minizinc-runtime.e2e.mjs`; modify `src/minizinc/run.js`, `vite.config.js`, lockfile.

**Interfaces:** Produce `createBrowserRunner()` and reducer state that is keyed by run revision/id.

- [ ] **Step 1: Write failing protocol tests.** Assert `sourceChanged` clears a prior result, and a late event for run 1 cannot replace a successful run 2 result.

- [ ] **Step 2: Verify RED.** Run `node --test tests/minizinc.worker.test.js`. Expected: FAIL with missing protocol exports.

- [ ] **Step 3: Implement the strict protocol.** Main-to-worker is `{ type: 'run', runId, project, input, solver }`; worker-to-main is `{ type: 'event', runId, event }` or `{ type: 'fatal', runId, message }`. Workers receive only parsed projects. Cap retained event bytes. Stop uses `terminate()`, then creates a fresh worker on the next run.

- [ ] **Step 4: Implement the worker and assets.** Lazy-load packaged WASM/data on first Run, write only virtual project files to the MiniZinc filesystem, and forward structured events. Update Vite/PWA asset handling so worker, WASM, and data are build output and precached. Never initialize MiniZinc during normal app load.

- [ ] **Step 5: Verify GREEN.** Run `node --test tests/minizinc.worker.test.js && npm run build`. Expected: PASS with runtime assets in build output.

- [ ] **Step 6: Add the failing actual-WASM browser test.** Visit `#/solver-lab`, tap `lab-run`, then assert `lab-status` is `SUCCESS` and `lab-result` contains `"goodNight":true`. Run `node tests/minizinc-runtime.e2e.mjs`; expected now: FAIL because the route is not yet present. This test becomes green in Task 3 and proves real WASM is used.

- [ ] **Step 7: Commit.** `git add src/minizinc/protocol.js src/minizinc/worker.js src/minizinc/run.js vite.config.js tests/minizinc.worker.test.js tests/minizinc-runtime.e2e.mjs package-lock.json && git commit -m "feat: run MiniZinc projects in a browser worker"`.

## Task 3: Build the isolated mobile MiniZinc Lab

**Files:** Create `src/pages/MiniZincLabPage.jsx`, `src/minizinc/labStore.js`, `tests/minizinc-lab.test.js`; modify `src/App.jsx`, `src/strings.js`, `tests/minizinc-runtime.e2e.mjs`.

**Interfaces:** `/solver-lab` sits outside `PlanProvider`; `labStore` persists only parsed projects under `guard.minizinc-lab.v1`.

- [ ] **Step 1: Write failing storage tests.** Save/load a valid project and prove invalid imported JSON leaves the preceding draft intact. Include an assertion that Lab storage does not write a plan hash/fragment.

- [ ] **Step 2: Verify RED, then implement storage.** Run `node --test tests/minizinc-lab.test.js`; expected FAIL before `labStore.js`, PASS after. On absent/invalid saved content load the built-in example. Import validates first and never auto-runs; export uses the existing download helper.

- [ ] **Step 3: Write failing Lab flow test.** Run the example to `SUCCESS`; edit Program to `syntax error` and assert Result clears/stales; run again and assert `ERROR`; restore example, run Tests, and assert the one-hour-wake semantic case passes.

- [ ] **Step 4: Implement the smallest accessible UI.** Add `/solver-lab` outside `PlanProvider`; use MUI tabs Program, Input, Result, Tests. Program has entry and named include file selector; Input handles JSON/DZN; actions are Run, Stop, Restore Example, Import, Export. Status uses `aria-live`; diagnostics render as text; any source/input edit visibly invalidates result. Tests compare selected semantic fields, never an arbitrary equivalent assignment.

- [ ] **Step 5: Finish actual browser coverage.** Extend `tests/minizinc-runtime.e2e.mjs` for success, syntax error, UNSAT, Stop then new Run, stale-event rejection, persistence/reload, rejected import, and test-tab output. Run at Pixel viewport, tap every action, and capture a fresh screenshot showing passing direct-model output.

- [ ] **Step 6: Verify GREEN and commit.** Run `node tests/minizinc-runtime.e2e.mjs && npm test && npm run lint && npm run build`; expected PASS. Commit: `git add src/pages/MiniZincLabPage.jsx src/minizinc/labStore.js src/App.jsx src/strings.js tests/minizinc-lab.test.js tests/minizinc-runtime.e2e.mjs && git commit -m "feat: add browser MiniZinc test lab"`.

## Task 4: Document and retain the production safety boundary

**Files:** Modify `README.md`, `docs/plans/17-illegal-states-and-solver-boundaries.md`, `docs/superpowers/specs/2026-09-17-minizinc-lab-and-night-rest-design.md`.

- [ ] **Step 1: State and verify three boundaries.** Lab projects never alter schedule fragments/pins/history/exports; execution uses bundled WASM plus virtual files only; custom output cannot be an `AcceptedSchedule` without immutable bundled MiniZinc-core validation.

- [ ] **Step 2: Document route, project format, offline assets, persistence/import/export, and MiniZinc Playground as the general-purpose editor.**

- [ ] **Step 3: Final verification and commit.** Run `npm test && npm run lint && npm run build && node tests/minizinc-runtime.e2e.mjs`; expected PASS and a fresh Lab screenshot. Commit: `git add README.md docs/plans/17-illegal-states-and-solver-boundaries.md docs/superpowers/specs/2026-09-17-minizinc-lab-and-night-rest-design.md && git commit -m "docs: define MiniZinc Lab safety boundary"`.

## Plan self-review

- Tasks 1–2 establish direct model correctness and actual WASM execution.
- Task 3 covers UI, phone interaction, persistence, transfer, stale outputs, and semantic tests.
- Task 4 prevents a Lab model from bypassing schedule authority.
- Every execution entry point consumes `parseProject`; plan state never crosses the Lab boundary.
