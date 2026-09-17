const NIGHT_START = 20 * 60;
const input = (segments, nightStart = 0, nightEnd = 900) => ({
  format: 'json',
  value: JSON.stringify({
    nightStart: NIGHT_START + nightStart,
    nightEnd: NIGHT_START + nightEnd,
    segments: segments.map((segment) => ({ ...segment, start: NIGHT_START + segment.start, end: NIGHT_START + segment.end })),
  }),
});

const rest = (start, end, available = true) => ({ start, end, available, missionId: null, sleepable: false });
const duty = (start, end, missionId, sleepable = false) => ({ start, end, available: true, missionId, sleepable });

export const nightRestCases = [
  {
    name: 'four hours rest, one hour duty, four hours rest',
    input: input([rest(0, 240), duty(240, 300, 'gate'), rest(300, 540), rest(540, 900, false)]),
    expectedStatus: 'SUCCESS',
    expected: { totalRestMinutes: 480, awakeEpisodeCount: 1, maxAwakeEpisodeMinutes: 60, wakeUpCount: 1, goodNight: true },
  },
  {
    name: 'four hours rest, two hours duty, four hours rest',
    input: input([rest(0, 240), duty(240, 360, 'gate'), rest(360, 600)], 0, 600),
    expectedStatus: 'SUCCESS',
    expected: { totalRestMinutes: 480, awakeEpisodeCount: 1, maxAwakeEpisodeMinutes: 120, wakeUpCount: 1, goodNight: true },
  },
  {
    name: 'a 121-minute duty misses a good night',
    input: input([rest(0, 240), duty(240, 361, 'gate'), rest(361, 841)], 0, 841),
    expectedStatus: 'SUCCESS',
    expected: { totalRestMinutes: 720, awakeEpisodeCount: 1, maxAwakeEpisodeMinutes: 121, wakeUpCount: 1, goodNight: false },
  },
  {
    name: 'two duties are two awake episodes',
    input: input([rest(0, 240), duty(240, 300, 'gate'), rest(300, 360), duty(360, 420, 'gate'), rest(420, 900)], 0, 900),
    expectedStatus: 'SUCCESS',
    expected: { totalRestMinutes: 780, awakeEpisodeCount: 2, maxAwakeEpisodeMinutes: 60, wakeUpCount: 2, goodNight: false },
  },
  {
    name: 'adjacent different missions are one awake episode',
    input: input([rest(0, 240), duty(240, 300, 'gate'), duty(300, 360, 'kitchen'), rest(360, 840)], 0, 840),
    expectedStatus: 'SUCCESS',
    expected: { totalRestMinutes: 720, awakeEpisodeCount: 1, maxAwakeEpisodeMinutes: 120, wakeUpCount: 1, goodNight: true },
  },
  {
    name: 'sleepable on-call duty counts as rest',
    input: input([duty(0, 900, 'on-call', true)]),
    expectedStatus: 'SUCCESS',
    expected: { totalRestMinutes: 900, awakeEpisodeCount: 0, maxAwakeEpisodeMinutes: 0, wakeUpCount: 0, goodNight: true },
  },
  {
    name: 'an eight-hour window with duty misses the total-rest target',
    input: input([rest(0, 420), duty(420, 480, 'gate')], 0, 480),
    expectedStatus: 'SUCCESS',
    expected: { totalRestMinutes: 420, awakeEpisodeCount: 1, maxAwakeEpisodeMinutes: 60, wakeUpCount: 1, goodNight: false },
  },
  {
    name: 'split driver rest meets six hours but not the eight-hour target',
    input: input([rest(0, 180), duty(180, 300, 'drive'), rest(300, 480), duty(480, 600, 'drive')], 0, 600),
    expectedStatus: 'SUCCESS',
    expected: { totalRestMinutes: 360, awakeEpisodeCount: 2, maxAwakeEpisodeMinutes: 120, wakeUpCount: 2, goodNight: false },
  },
  {
    name: 'a pinned long shift beginning at night start is not a wake-up',
    input: input([duty(0, 240, 'pinned-long-shift'), rest(240, 720)], 0, 720),
    expectedStatus: 'SUCCESS',
    expected: { totalRestMinutes: 480, awakeEpisodeCount: 1, maxAwakeEpisodeMinutes: 240, wakeUpCount: 0, goodNight: false },
  },
  {
    name: 'off-grid 30-minute duty preserves exact minutes after clipping',
    input: input([rest(-30, 15), duty(15, 45, 'gate'), rest(45, 930)]),
    expectedStatus: 'SUCCESS',
    expected: { totalRestMinutes: 870, awakeEpisodeCount: 1, maxAwakeEpisodeMinutes: 30, wakeUpCount: 1, goodNight: true },
  },
];

export const nightRestProject = {
  schemaVersion: 1,
  entry: 'main.mzn',
  files: {
    'main.mzn': `
int: nightStart;
int: nightEnd;
int: segmentCount;
array[1..segmentCount] of int: starts;
array[1..segmentCount] of int: ends;
array[1..segmentCount] of bool: available;
array[1..segmentCount] of int: missionIds;
array[1..segmentCount] of bool: sleepable;

array[1..segmentCount] of var bool: awake = [available[i] /\\ missionIds[i] > 0 /\\ not sleepable[i] | i in 1..segmentCount];
array[1..segmentCount] of var bool: rest = [available[i] /\\ not awake[i] | i in 1..segmentCount];
array[1..segmentCount] of var bool: episodeStart = [if i = 1 then awake[i] else awake[i] /\\ (not awake[i - 1] \\/ starts[i] != ends[i - 1]) endif | i in 1..segmentCount];
array[1..segmentCount] of var bool: wakeUp = [if i = 1 then false else episodeStart[i] /\\ rest[i - 1] endif | i in 1..segmentCount];
array[1..segmentCount] of var 0..(nightEnd - nightStart): awakeRun;
constraint forall(i in 1..segmentCount)(awakeRun[i] = if awake[i] then ends[i] - starts[i] + (if i = 1 \\/ starts[i] != ends[i - 1] \\/ not awake[i - 1] then 0 else awakeRun[i - 1] endif) else 0 endif);

var int: totalRestMinutes = sum(i in 1..segmentCount)(if rest[i] then ends[i] - starts[i] else 0 endif);
var int: awakeEpisodeCount = sum(i in 1..segmentCount)(bool2int(episodeStart[i]));
var int: maxAwakeEpisodeMinutes = max(awakeRun);
var int: wakeUpCount = sum(i in 1..segmentCount)(bool2int(wakeUp[i]));
var bool: goodNight = totalRestMinutes >= 480 /\\ awakeEpisodeCount <= 1 /\\ maxAwakeEpisodeMinutes <= 120;

solve satisfy;
output ["{\\"totalRestMinutes\\": ", show(totalRestMinutes), ", \\"awakeEpisodeCount\\": ", show(awakeEpisodeCount), ", \\"maxAwakeEpisodeMinutes\\": ", show(maxAwakeEpisodeMinutes), ", \\"wakeUpCount\\": ", show(wakeUpCount), ", \\"goodNight\\": ", show(goodNight), "}"];
`,
  },
  input: nightRestCases[0].input,
  tests: nightRestCases,
  solver: 'gecode',
};
