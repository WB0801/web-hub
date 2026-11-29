import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

test('P1 shares the exact encoding with the packer and reports UTF-8 bytes', async () => {
  const labFile = new URL('../tools/stage312/p1.mjs', import.meta.url);
  const source = await readFile(labFile, 'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return '';
  });
  const input = '羽林之巅–🏸'.repeat(20000);
  const byteLength = Buffer.byteLength(input);
  let calls = 0;
  let encoded;
  const context = {
    utf8Encode250(raw) {
      calls++;
      encoded = new TextEncoder().encode(raw);
      return encoded;
    },
    pack(raw, bytes) {
      assert.equal(raw, input);
      assert.equal(bytes, encoded);
      return 'SDZ250:test';
    },
    input
  };
  assert.match(source, /export function prepareP1312/, 'isolated P1 path must exist');
  const result = runInNewContext(source.replaceAll('export function ', 'function ') +
    '\nprepareP1312(input, pack);', context);
  assert.equal(calls, 1);
  assert.equal(result.byteLength, byteLength);
  assert.equal(result.packed, 'SDZ250:test');
});
