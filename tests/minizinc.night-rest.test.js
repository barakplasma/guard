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

test('the direct runner reports syntax errors and contradictions structurally', async () => {
  const syntax = await runProject({ ...nightRestProject, files: { 'main.mzn': 'this is not MiniZinc' } }, { format: 'json', value: '{}' });
  const contradiction = await runProject({ ...nightRestProject, files: { 'main.mzn': 'constraint false; solve satisfy;' } }, { format: 'json', value: '{}' });

  assert.equal(syntax.status, 'ERROR');
  assert.equal(contradiction.status, 'UNSATISFIABLE');
});
