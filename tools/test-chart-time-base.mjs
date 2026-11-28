import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const names = [
  'normalizeTimestampMs',
  'pushNumericSeries',
  'estimateDerivedChartIntervalMs',
  'pushDerivedChartValues'
];

function extractFunction(name) {
  const match = html.match(new RegExp(`      function ${name}\\([\\s\\S]*?\\n      }`));
  assert.ok(match, `could not find ${name} in index.html`);
  return match[0];
}

const context = vm.createContext({
  MAX_CHART_POINTS: 10000,
  MAX_CHART_HISTORY_MS: 60000,
  nowPreciseMs: () => 0
});
vm.runInContext(names.map(extractFunction).join('\n'), context);

function getPoints(mode, timestamps, values, bases) {
  const runtime = {
    mode,
    textBaseTimestamp: 0,
    binaryBaseTimestamp: 0,
    numericSeries: {},
    fieldTypes: new Map(),
    successfulFrames: [],
    chartFrameCount: 1,
    chartFrameIntervalMs: 1,
    ...bases
  };
  timestamps.forEach((timestamp, index) => {
    context.pushDerivedChartValues(runtime, { sample: values[index] }, timestamp);
  });
  return JSON.parse(JSON.stringify(
    runtime.numericSeries['parsed.sample'].map(({ t, v }) => ({ t, v }))
  ));
}

test('binary parsed values use the binary receive-time base', () => {
  assert.deepEqual(
    getPoints('binary', [100000, 101000, 102000], [0, 128, 255], { binaryBaseTimestamp: 100000 }),
    [{ t: 0, v: 0 }, { t: 1000, v: 128 }, { t: 2000, v: 255 }]
  );
});

test('text parsed values retain the text receive-time base', () => {
  assert.deepEqual(
    getPoints('text', [200000, 200250], [1, 2], { textBaseTimestamp: 200000 }),
    [{ t: 0, v: 1 }, { t: 250, v: 2 }]
  );
});

test('parser mode chooses the base even when both clocks are populated', () => {
  assert.deepEqual(
    getPoints('binary', [101000], [128], { binaryBaseTimestamp: 100000, textBaseTimestamp: 90000 }),
    [{ t: 1000, v: 128 }]
  );
});
