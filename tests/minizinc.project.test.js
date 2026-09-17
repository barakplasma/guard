import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_SOURCE_BYTES, exportProject, parseProject } from '../src/minizinc/project.js';

test('rejects external includes and oversized source', () => {
  assert.throws(
    () => parseProject({ entry: 'main.mzn', files: { 'main.mzn': 'include "https://bad";' } }),
    /include/i,
  );
  assert.throws(
    () => parseProject({ entry: 'main.mzn', files: { 'main.mzn': 'x'.repeat(MAX_SOURCE_BYTES + 1) } }),
    /size/i,
  );
});

const project = () => ({
  schemaVersion: 1,
  entry: 'main.mzn',
  files: { 'main.mzn': 'int: answer; solve satisfy;' },
  input: { format: 'json', value: '{"answer": 42}' },
  tests: [],
  solver: 'gecode',
});

test('accepts a complete virtual project and exports its validated fields', () => {
  const parsed = parseProject(project());

  assert.deepEqual(JSON.parse(exportProject(parsed)), project());
});

test('rejects paths and malformed input before the project can run', () => {
  assert.throws(() => parseProject({ ...project(), entry: '../main.mzn' }), /path/i);
  assert.throws(() => parseProject({ ...project(), files: { '/main.mzn': 'solve satisfy;' } }), /path/i);
  assert.throws(() => parseProject({ ...project(), input: { format: 'json', value: '{' } }), /input/i);
  assert.throws(() => parseProject({ ...project(), solver: 'remote' }), /solver/i);
});

test('contains includes within the supplied virtual project files', () => {
  assert.throws(
    () => parseProject({ ...project(), files: { 'main.mzn': 'include "local-file.mzn"; solve satisfy;' } }),
    /include/i,
  );
  assert.doesNotThrow(() => parseProject({
    ...project(),
    files: {
      'main.mzn': 'include "local-file.mzn"; solve satisfy;',
      'local-file.mzn': 'int: local = 1;',
    },
  }));
});
