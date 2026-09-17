export const MAX_RETAINED_EVENT_BYTES = 256 * 1024;

const finalStatuses = new Set(['SUCCESS', 'UNSATISFIABLE', 'ERROR', 'UNKNOWN', 'CANCELLED']);
const encoder = new TextEncoder();

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const validRunId = (value) => Number.isSafeInteger(value) && value > 0;

function assertProtocol(condition, message) {
  if (!condition) throw new TypeError(`Invalid MiniZinc worker message: ${message}`);
}

function eventBytes(event) {
  try {
    return encoder.encode(JSON.stringify(event)).byteLength;
  } catch {
    return MAX_RETAINED_EVENT_BYTES + 1;
  }
}

function retainEvent(state, event) {
  const bytes = eventBytes(event);
  if (bytes > MAX_RETAINED_EVENT_BYTES - state.retainedEventBytes) {
    return { ...state, eventsTruncated: true };
  }
  return { ...state, events: [...state.events, event], retainedEventBytes: state.retainedEventBytes + bytes };
}

export function parseRunRequest(value) {
  assertProtocol(isRecord(value) && value.type === 'run', 'type must be run');
  assertProtocol(validRunId(value.runId), 'run id is invalid');
  assertProtocol(isRecord(value.project), 'project is required');
  assertProtocol(isRecord(value.input), 'input is required');
  assertProtocol(typeof value.solver === 'string', 'solver is required');
  return { type: 'run', runId: value.runId, project: value.project, input: value.input, solver: value.solver };
}

export function parseWorkerMessage(value) {
  assertProtocol(isRecord(value), 'message must be an object');
  assertProtocol(validRunId(value.runId), 'run id is invalid');
  if (value.type === 'event') {
    assertProtocol(isRecord(value.event) && typeof value.event.type === 'string', 'event is invalid');
    return { type: 'event', runId: value.runId, event: value.event };
  }
  assertProtocol(value.type === 'fatal' && typeof value.message === 'string', 'message type is invalid');
  return { type: 'fatal', runId: value.runId, message: value.message };
}

export function initialRunState() {
  return {
    revision: 0,
    runId: null,
    status: 'IDLE',
    result: null,
    error: null,
    events: [],
    retainedEventBytes: 0,
    eventsTruncated: false,
  };
}

function runningState(state, runId) {
  return { ...initialRunState(), revision: state.revision, runId, status: 'RUNNING' };
}

export function reduceRunState(state, action) {
  if (action?.type === 'sourceChanged') return { ...initialRunState(), revision: state.revision + 1 };
  if (action?.type === 'runStarted' && validRunId(action.runId)) return runningState(state, action.runId);
  if (action?.type !== 'workerMessage') return state;

  let message;
  try {
    message = parseWorkerMessage(action.message);
  } catch {
    return state;
  }
  if (message.runId !== state.runId) return state;

  if (message.type === 'fatal') return retainEvent({ ...state, status: 'ERROR', result: null, error: message.message }, { type: 'fatal', message: message.message });

  const retained = retainEvent(state, message.event);
  if (message.event.type !== 'result') return retained;
  const status = finalStatuses.has(message.event.status) ? message.event.status : 'UNKNOWN';
  return { ...retained, status, result: message.event.solution ?? null, error: status === 'ERROR' ? message.event.message ?? 'MiniZinc failed' : null };
}
