import assert from 'node:assert/strict';
import test from 'node:test';
import { nightRestCases, nightRestProject } from '../src/minizinc/examples/nightRest.js';
import { runProject } from '../src/minizinc/run.js';

test('the real MiniZinc night-rest fixture reports the selected semantic fields', async () => {
  for (const { name, input, expectedStatus, expected } of nightRestCases) {
    const result = await runProject(nightRestProject, input);

    assert.equal(result.status, expectedStatus, name);
    if (expected) assert.deepEqual(Object.fromEntries(Object.keys(expected).map((key) => [key, result.solution[key]])), expected, name);
  }
});

test('the fixture uses the default 20:00–11:00 night and separates duty around a time gap', async () => {
  const defaultInput = JSON.parse(nightRestProject.input.value);
  const gapInput = {
    format: 'json',
    value: JSON.stringify({
      nightStart: 1200,
      nightEnd: 2100,
      segments: [
        { start: 1200, end: 1260, available: true, missionId: 'gate', sleepable: false },
        { start: 1320, end: 1380, available: true, missionId: 'gate', sleepable: false },
      ],
    }),
  };

  assert.deepEqual({ nightStart: defaultInput.nightStart, nightEnd: defaultInput.nightEnd }, { nightStart: 1200, nightEnd: 2100 });
  const result = await runProject(nightRestProject, gapInput);
  assert.deepEqual(result.solution, { totalRestMinutes: 780, awakeEpisodeCount: 2, maxAwakeEpisodeMinutes: 60, wakeUpCount: 1, goodNight: false });
});

test('the direct runner reports syntax errors and contradictions structurally', async () => {
  const syntax = await runProject({ ...nightRestProject, files: { 'main.mzn': 'this is not MiniZinc' } }, { format: 'json', value: '{}' });
  const contradiction = await runProject({ ...nightRestProject, files: { 'main.mzn': 'constraint false; solve satisfy;' } }, { format: 'json', value: '{}' });

  assert.equal(syntax.status, 'ERROR');
  assert.equal(contradiction.status, 'UNSATISFIABLE');
});
