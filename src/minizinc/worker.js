import { init } from 'minizinc';
import minizincWorkerURL from 'minizinc/minizinc-worker.js?url';
import minizincWasmURL from 'minizinc/minizinc.wasm?url';
import minizincDataURL from 'minizinc/minizinc.data?url';
import { parseProject } from './project.js';
import { parseRunRequest } from './protocol.js';
import { runProject } from './run.js';

let runtimeReady;

function ensureRuntime() {
  runtimeReady ??= init({
    workerURL: minizincWorkerURL,
    wasmURL: minizincWasmURL,
    dataURL: minizincDataURL,
    numWorkers: 1,
  });
  return runtimeReady;
}

function message(error) {
  return error instanceof Error ? error.message : String(error);
}

self.addEventListener('message', async ({ data }) => {
  let request;
  try {
    request = parseRunRequest(data);
  } catch (error) {
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- Dedicated workers do not accept a target origin.
    if (Number.isSafeInteger(data?.runId) && data.runId > 0) self.postMessage({ type: 'fatal', runId: data.runId, message: message(error) });
    return;
  }

  try {
    const project = parseProject({ ...request.project, input: request.input, solver: request.solver });
    await ensureRuntime();
    const result = await runProject(project, project.input, {
      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- Dedicated workers do not accept a target origin.
      onEvent: (event) => self.postMessage({ type: 'event', runId: request.runId, event }),
    });
    // oxlint-disable unicorn/require-post-message-target-origin -- Dedicated workers do not accept a target origin.
    self.postMessage({
      type: 'event',
      runId: request.runId,
      event: { type: 'result', status: result.status, solution: result.solution },
    });
    // oxlint-enable unicorn/require-post-message-target-origin
  } catch (error) {
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- Dedicated workers do not accept a target origin.
    self.postMessage({ type: 'fatal', runId: request.runId, message: message(error) });
  }
});
