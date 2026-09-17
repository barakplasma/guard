import { Model } from 'minizinc';
import { parseProject } from './project.js';
import { parseWorkerMessage } from './protocol.js';

const finalStatuses = new Map([
  ['ALL_SOLUTIONS', 'SUCCESS'],
  ['OPTIMAL_SOLUTION', 'SUCCESS'],
  ['SATISFIED', 'SUCCESS'],
  ['UNSATISFIABLE', 'UNSATISFIABLE'],
  ['ERROR', 'ERROR'],
  ['UNKNOWN', 'UNKNOWN'],
  ['UNBOUNDED', 'UNKNOWN'],
  ['UNSAT_OR_UNBOUNDED', 'UNKNOWN'],
]);

function prepareNightRestInput(input) {
  if (input.format !== 'json') return input;
  const data = JSON.parse(input.value);
  if (!Array.isArray(data.segments) || !Number.isInteger(data.nightStart) || !Number.isInteger(data.nightEnd)) return input;

  if (data.nightStart >= data.nightEnd) throw new TypeError('Invalid night-rest input: night bounds are invalid');
  const missionIds = new Map();
  const segments = data.segments
    .map((segment) => {
      if (!segment || !Number.isInteger(segment.start) || !Number.isInteger(segment.end) || typeof segment.available !== 'boolean' || typeof segment.sleepable !== 'boolean') {
        throw new TypeError('Invalid night-rest input: segment is invalid');
      }
      const start = Math.max(data.nightStart, segment.start);
      const end = Math.min(data.nightEnd, segment.end);
      if (end <= start) return null;
      const missionId = segment.missionId ?? null;
      if (missionId !== null && typeof missionId !== 'string') throw new TypeError('Invalid night-rest input: mission id is invalid');
      if (missionId !== null && !missionIds.has(missionId)) missionIds.set(missionId, missionIds.size + 1);
      return { ...segment, start, end, missionId };
    })
    .filter(Boolean)
    .sort((a, b) => a.start - b.start || a.end - b.end);

  if (segments.length === 0) throw new TypeError('Invalid night-rest input: no segment intersects the night');
  for (let index = 1; index < segments.length; index += 1) {
    if (segments[index - 1].end > segments[index].start) throw new TypeError('Invalid night-rest input: segments overlap');
  }
  const completeSegments = [];
  let cursor = data.nightStart;
  for (const segment of segments) {
    if (cursor < segment.start) completeSegments.push({ start: cursor, end: segment.start, available: true, missionId: null, sleepable: false });
    completeSegments.push(segment);
    cursor = segment.end;
  }
  if (cursor < data.nightEnd) completeSegments.push({ start: cursor, end: data.nightEnd, available: true, missionId: null, sleepable: false });

  return {
    format: 'json',
    value: JSON.stringify({
      nightStart: data.nightStart,
      nightEnd: data.nightEnd,
      segmentCount: completeSegments.length,
      starts: completeSegments.map(({ start }) => start),
      ends: completeSegments.map(({ end }) => end),
      available: completeSegments.map(({ available }) => available),
      missionIds: completeSegments.map(({ missionId }) => missionId === null ? 0 : missionIds.get(missionId)),
      sleepable: completeSegments.map(({ sleepable }) => sleepable),
    }),
  };
}

function solutionJson(event) {
  const output = event.output.default ?? event.output.raw;
  if (typeof output !== 'string') return null;
  try {
    return JSON.parse(output);
  } catch {
    return null;
  }
}

export async function runProject(project, input, options = {}) {
  const validatedProject = parseProject(project);
  const validatedInput = parseProject({ ...validatedProject, input: input ?? validatedProject.input }).input;
  if (options.signal?.aborted) return { status: 'CANCELLED', solution: null, events: [] };

  const model = new Model();
  for (const [path, source] of Object.entries(validatedProject.files)) model.addFile(path, source, path === validatedProject.entry);
  const preparedInput = prepareNightRestInput(validatedInput);
  if (preparedInput.format === 'json') {
    const data = JSON.parse(preparedInput.value);
    if (Object.keys(data).length > 0) model.addJson(data);
  }
  else model.addDznString(preparedInput.value);

  const events = [];
  const receive = (event) => {
    events.push(event);
    options.onEvent?.(event);
  };
  const solve = model.solve({ options: { solver: validatedProject.solver, ...options.solverOptions } });
  let cancelled = false;
  const cancel = () => {
    cancelled = true;
    solve.cancel();
  };
  options.signal?.addEventListener('abort', cancel, { once: true });
  const timeout = options.timeoutMs ? setTimeout(cancel, options.timeoutMs) : null;
  for (const type of ['solution', 'status', 'error', 'exit']) solve.on(type, receive);

  try {
    const result = await solve;
    const solutionEvent = events.toReversed().find((event) => event.type === 'solution') ?? result.solution;
    return {
      status: cancelled ? 'CANCELLED' : finalStatuses.get(result.status) ?? 'UNKNOWN',
      solution: solutionEvent ? solutionJson(solutionEvent) : null,
      events,
    };
  } catch (error) {
    receive({ type: 'error', message: error instanceof Error ? error.message : String(error) });
    return { status: cancelled ? 'CANCELLED' : 'ERROR', solution: null, events };
  } finally {
    if (timeout) clearTimeout(timeout);
    options.signal?.removeEventListener('abort', cancel);
  }
}

function createDefaultWorker() {
  return new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
}

export function createBrowserRunner({ createWorker = createDefaultWorker, onMessage } = {}) {
  let worker = null;
  let active = null;
  let nextRunId = 0;

  const resetWorker = () => {
    worker?.terminate();
    worker = null;
  };

  const finish = (runId, result) => {
    if (active?.runId !== runId) return;
    const { resolve } = active;
    active = null;
    resolve(result);
  };

  const ensureWorker = () => {
    if (worker) return;
    worker = createWorker();
    worker.addEventListener('message', ({ data }) => {
      let message;
      try {
        message = parseWorkerMessage(data);
      } catch {
        return;
      }
      if (message.runId !== active?.runId) return;
      onMessage?.(message);
      if (message.type === 'fatal') {
        finish(message.runId, { status: 'ERROR', solution: null, message: message.message });
        resetWorker();
      }
      if (message.type === 'event' && message.event.type === 'result') finish(message.runId, { status: message.event.status, solution: message.event.solution ?? null });
    });
    worker.addEventListener('error', () => {
      finish(active?.runId, { status: 'ERROR', solution: null, message: 'MiniZinc worker failed' });
      resetWorker();
    });
  };

  const stop = () => {
    const runId = active?.runId;
    resetWorker();
    if (runId) finish(runId, { status: 'CANCELLED', solution: null });
  };

  const run = (project, input = project?.input, solver = project?.solver) => {
    const parsedProject = parseProject({ ...project, input, solver });
    if (active) stop();
    const runId = ++nextRunId;
    ensureWorker();

    return new Promise((resolve) => {
      active = { runId, resolve };
      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- Dedicated workers do not accept a target origin.
      worker.postMessage({ type: 'run', runId, project: parsedProject, input: parsedProject.input, solver: parsedProject.solver });
    });
  };

  return { run, stop };
}
