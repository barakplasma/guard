# MiniZinc Lab and Night-Rest Design

## Goal

Replace the continuous-sleep preference with a sleep-quality objective that
reflects one short nighttime wake-up, and provide a browser-only MiniZinc Lab
that executes and tests real MiniZinc programs without Node or a rebuild.

## Scope and sequencing

The work is deliberately split into independent slices:

1. Define and directly test the night-rest MiniZinc quantities.
2. Build the browser-only Lab and its real-WASM test runner.
3. Add local Lab projects with editable include files and import/export.
4. Only after ADR 017's production migration, consider using custom policy
   models to propose production schedules.

The Lab is not a general IDE or a JavaScript plugin platform. MiniZinc include
files are the extension mechanism. The existing official MiniZinc Playground
remains suitable for general-purpose editing and sharing.

## Night-rest policy

The default night window is 20:00 through 11:00 in the viewer's timezone. It
remains a plan setting. All night-rest quantities are calculated only from the
intersection of availability and that window; unavailability is never counted
as sleep.

An on-call/sleepable assignment counts as rest. A non-sleepable assignment is
an awake interval. Adjacent awake intervals, including assignments to different
missions, form one awake episode. Episode bounds are clipped to the night
window.

For every employee and night, the model reports:

- `totalRestMinutes`: available minutes with no non-sleepable duty;
- `awakeEpisodeCount`: contiguous awake episodes;
- `maxAwakeEpisodeMinutes`: longest episode;
- `wakeUpCount`: episodes preceded by rest within the night; and
- `goodNight`: `totalRestMinutes >= 480`, at most one awake episode, and that
  episode is at most 120 minutes.

`wakeUpCount` distinguishes a duty already underway at 20:00 from a true
wake-up. The preference uses `awakeEpisodeCount`, not only `wakeUpCount`, so
duty at both night boundaries cannot look like zero disruption.

Thirty minutes is a preferred lower bound when proposing ordinary night shift
lengths, not a minimum wake duration in scoring: an unavoidable 15-minute duty
is better for sleep than a 30-minute duty. Shifts above two hours remain legal;
episodes over 120 minutes and especially over three hours receive a preference
penalty rather than becoming a staffing veto. The scheduler must never split a
shift merely to improve this score.

The lexicographic ladder is:

1. Qualification coverage and seats filled, preserving manual and logged
   commitments.
2. Slot integrity and configured qualification total-rest minimums.
3. Number of people reaching 480 total night-rest minutes.
4. Number of people with a `goodNight`.
5. Total-rest shortfalls, extra awake episodes, and awake minutes beyond 120.
6. Existing round-robin and variety objectives.

The former six-hour continuous-rest preference is superseded. Longest
continuous rest stays a reported diagnostic, not an objective. Every level
advances only after a proven optimum.

## MiniZinc Lab

The app gains an isolated, browser-only Lab route. It uses the bundled
MiniZinc WASM worker and therefore needs neither Node nor a rebuild at runtime.
Users can edit:

- a `main.mzn` entry program;
- optional, named `.mzn` include files;
- JSON or DZN input; and
- solver settings selected from bundled solvers.

The phone-sized interface uses Program, Input, Result, and Tests views. It
provides Run, Stop, Restore Example, Import Project, and Export Project.
Result shows raw structured MiniZinc events, final status, diagnostics with
file/line, runtime, and solver. Edited source invalidates prior output rather
than presenting it as current.

A direct test case contains the model files, input, expected final status, and
selected expected JSON output fields. Tests compare semantic quantities rather
than a particular interchangeable assignment. The test runner calls the real
WASM MiniZinc runtime; mocks may cover UI state only.

Initial built-in fixtures prove:

- 4h rest + 1h duty + 4h rest, and 4h + 2h + 4h, meet the one-episode target;
- an episode of 121 minutes, two episodes, and an eight-hour window with one
  hour of duty miss it as appropriate;
- adjacent duties form one episode;
- on-call duty counts as rest;
- split 3h + 3h driver rest meets the configured minimum but not the eight-hour
  target;
- pins and off-grid 30-minute duties preserve exact minute totals; and
- syntax errors, contradictory models, timeout/cancellation, input edits during
  a run, and import/reload behave honestly.

## Persistence, sharing, and limits

Lab projects are independent of schedule documents and persist locally in the
browser. A project has schema-versioned metadata, an entrypoint, named source
files, input, tests, and solver settings. Import/export transfers that complete
project as a file.

The Lab does not auto-run imported or shared code. It allows only virtual
project files and bundled library includes: no arbitrary URL imports. File and
output sizes are capped; a wall-clock watchdog terminates and recreates a
cancelled worker. Diagnostics are rendered as text.

Normal schedule fragments never contain arbitrary Lab source. A future,
dedicated Lab share fragment may include exact versioned source only when it
fits; otherwise export is offered. It must never trim schedule history or omit
source to fit.

## Production safety boundary

An edited kernel is unrestricted in the Lab but is not schedule authority. A
custom model may remove a pin constraint, weaken history, or fabricate
well-shaped output; validating it with the same editable model proves nothing.

If custom models later propose schedules, the result is bound to the exact
input and model digests, then checked by the immutable bundled MiniZinc
legality core before it can become an accepted schedule or logged duty. This
preserves ADR 017's single MiniZinc authority without recreating the retired
JavaScript checker.

## Non-goals

- No general-purpose IDE, remote plugin registry, JavaScript plugins, or URL
  fetching.
- No automatic mutation of plans, manual commitments, history, or exports from
  Lab output.
- No silent interpretation of short rest values as hours.
