export const PROJECT_SCHEMA_VERSION = 1;
export const MAX_SOURCE_BYTES = 256 * 1024;

const BUNDLED_SOLVERS = new Set(['gecode']);
const BUNDLED_INCLUDES = new Set(['globals.mzn']);
const textEncoder = new TextEncoder();
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function assertProject(condition, message) {
  if (!condition) throw new TypeError(`Invalid MiniZinc project: ${message}`);
}

function assertVirtualPath(path, label) {
  assertProject(typeof path === 'string' && path.length > 0, `${label} path is required`);
  assertProject(!/^[a-z][a-z\d+.-]*:/i.test(path) && !path.startsWith('/') && !path.includes('\\') && !path.split('/').includes('..'), `${label} path is not virtual`);
  assertProject(path.endsWith('.mzn'), `${label} path must end in .mzn`);
}

function validateSource(path, source) {
  assertProject(typeof source === 'string' && source.length > 0, `${path} source is required`);
  assertProject(textEncoder.encode(source).byteLength <= MAX_SOURCE_BYTES, `${path} source size exceeds ${MAX_SOURCE_BYTES} bytes`);

  return [...source.matchAll(/\binclude\s+"([^"]+)"/g)].map((match) => {
    assertVirtualPath(match[1], 'include');
    return match[1];
  });
}

function parseInput(input, label = 'input') {
  assertProject(isObject(input), `${label} is required`);
  assertProject(input.format === 'json' || input.format === 'dzn', `${label} format must be json or dzn`);
  assertProject(typeof input.value === 'string', `${label} value must be text`);
  if (input.format === 'json') {
    try {
      JSON.parse(input.value);
    } catch {
      assertProject(false, `${label} JSON is invalid`);
    }
  }
  return { format: input.format, value: input.value };
}

function parseTestCase(testCase, index) {
  const label = `test ${index + 1}`;
  assertProject(isObject(testCase), `${label} must be an object`);
  assertProject(typeof testCase.name === 'string' && testCase.name.length > 0, `${label} name is required`);
  assertProject(typeof testCase.expectedStatus === 'string', `${label} expected status is required`);
  assertProject(isObject(testCase.expected), `${label} expected fields are required`);
  return {
    name: testCase.name,
    input: parseInput(testCase.input, `${label} input`),
    expectedStatus: testCase.expectedStatus,
    expected: { ...testCase.expected },
  };
}

export function parseProject(value) {
  assertProject(isObject(value), 'project must be an object');
  assertProject(isObject(value.files) && Object.keys(value.files).length > 0, 'files are required');

  const files = {};
  const includes = [];
  for (const [path, source] of Object.entries(value.files)) {
    assertVirtualPath(path, 'source');
    includes.push(...validateSource(path, source));
    files[path] = source;
  }
  for (const include of includes) assertProject(Object.hasOwn(files, include) || BUNDLED_INCLUDES.has(include), `include ${include} is not supplied`);

  assertProject(value.schemaVersion === PROJECT_SCHEMA_VERSION, `schema version must be ${PROJECT_SCHEMA_VERSION}`);
  assertVirtualPath(value.entry, 'entry');
  assertProject(Object.hasOwn(files, value.entry), 'entry file is missing');
  assertProject(Array.isArray(value.tests), 'tests are required');
  assertProject(typeof value.solver === 'string' && BUNDLED_SOLVERS.has(value.solver), 'solver is not bundled');

  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    entry: value.entry,
    files,
    input: parseInput(value.input),
    tests: value.tests.map(parseTestCase),
    solver: value.solver,
  };
}

export function exportProject(project) {
  return JSON.stringify(parseProject(project));
}
