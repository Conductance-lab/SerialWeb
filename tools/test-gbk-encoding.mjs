import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { TextDecoder, TextEncoder } from 'node:util';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const names = [
  'normalizeEncodingLabel',
  'getGbkEncodeMap',
  'encodeGbkText',
  'decodeBytes',
  'encodeText',
  'getIncompleteRxTailLength'
];

function extractFunction(name) {
  const match = html.match(new RegExp(`      function ${name}\\([\\s\\S]*?\\n      }`));
  assert.ok(match, `could not find ${name} in index.html`);
  return match[0];
}

const context = vm.createContext({ TextDecoder, TextEncoder, Uint8Array, Map });
vm.runInContext([
  'let gbkEncodeMap = null;',
  ...names.map(extractFunction)
].join('\n'), context);

const bytes = (value) => Array.from(value);

test('GB2312 label decodes and encodes common Chinese text', () => {
  const source = Uint8Array.from([0xd6, 0xd0, 0xce, 0xc4]);
  assert.equal(context.decodeBytes(source, 'gb2312'), '中文');
  assert.deepEqual(bytes(context.encodeText('中文', 'gb2312')), [0xd6, 0xd0, 0xce, 0xc4]);
  assert.equal(context.decodeBytes(context.encodeText('中文', 'gb2312'), 'gb2312'), '中文');
});

test('GBK euro and replacement behavior are explicit', () => {
  assert.deepEqual(bytes(context.encodeText('€🙂', 'gb2312')), [0x80, 0x3f]);
  assert.equal(context.decodeBytes(Uint8Array.from([0x80]), 'gb2312'), '€');
});

test('GBK receive buffering holds only a valid incomplete lead byte', () => {
  assert.equal(context.getIncompleteRxTailLength(Uint8Array.from([0xd6]), 'gb2312'), 1);
  assert.equal(context.getIncompleteRxTailLength(Uint8Array.from([0xd6, 0xd0]), 'gb2312'), 0);
  assert.equal(context.getIncompleteRxTailLength(Uint8Array.from([0x41, 0xd6, 0xd0]), 'gb2312'), 0);
  assert.equal(context.getIncompleteRxTailLength(Uint8Array.from([0xd6, 0x20]), 'gb2312'), 0);
});

test('GBK receive text survives a character split across serial reads', () => {
  let pending = null;
  let received = '';
  for (const chunk of [Uint8Array.from([0xd6]), Uint8Array.from([0xd0, 0x41])]) {
    const source = pending ? Uint8Array.from([...pending, ...chunk]) : chunk;
    const holdLength = context.getIncompleteRxTailLength(source, 'gb2312');
    pending = holdLength ? source.slice(source.length - holdLength) : null;
    received += context.decodeBytes(
      holdLength ? source.slice(0, source.length - holdLength) : source,
      'gb2312'
    );
  }
  assert.equal(received, '中A');
  assert.equal(pending, null);
});
