import assert from 'node:assert/strict';
import test from 'node:test';
import { initialRunState, reduceRunState } from '../src/minizinc/protocol.js';
import { createBrowserRunner } from '../src/minizinc/run.js';
import { nightRestProject } from '../src/minizinc/examples/nightRest.js';

test('sourceChanged clears a prior run result', () => {
  const completed = reduceRunState(
    reduceRunState(initialRunState(), { type: 'runStarted', runId: 1 }),
    { type: 'workerMessage', message: { type: 'event', runId: 1, event: { type: 'result', status: 'SUCCESS', solution: { goodNight: true } } } },
  );

  const changed = reduceRunState(completed, { type: 'sourceChanged' });

  assert.equal(changed.status, 'IDLE');
  assert.equal(changed.result, null);
  assert.deepEqual(changed.events, []);
});

test('a late event cannot replace the successful result for a newer run', () => {
  const successfulSecondRun = reduceRunState(
    reduceRunState(
      reduceRunState(initialRunState(), { type: 'runStarted', runId: 1 }),
      { type: 'runStarted', runId: 2 },
    ),
    { type: 'workerMessage', message: { type: 'event', runId: 2, event: { type: 'result', status: 'SUCCESS', solution: { goodNight: true } } } },
  );

  const afterLateFirstRun = reduceRunState(
    successfulSecondRun,
    { type: 'workerMessage', message: { type: 'event', runId: 1, event: { type: 'result', status: 'ERROR', solution: null } } },
  );

  assert.equal(afterLateFirstRun.runId, 2);
  assert.equal(afterLateFirstRun.status, 'SUCCESS');
  assert.deepEqual(afterLateFirstRun.result, { goodNight: true });
});

test('browser runner sends only a validated run request and resolves structured worker output', async () => {
  const sent = [];
  const worker = {
    postMessage: (message) => sent.push(message),
    terminate: () => {},
    addEventListener: (type, listener) => { worker[type] = listener; },
    emit: (data) => worker.message({ data }),
  };
  const runner = createBrowserRunner({ createWorker: () => worker });
  const result = runner.run(nightRestProject);

  assert.deepEqual(sent[0], {
    type: 'run',
    runId: 1,
    project: nightRestProject,
    input: nightRestProject.input,
    solver: 'gecode',
  });
  worker.emit({ type: 'event', runId: 1, event: { type: 'result', status: 'SUCCESS', solution: { goodNight: true } } });

  assert.deepEqual(await result, { status: 'SUCCESS', solution: { goodNight: true } });
});
