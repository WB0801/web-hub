import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { buildGame, marker, renderGame } from '../tools/build.mjs';
import { pack250, unpack250, utf8Decode250, utf8Encode250 } from '../src/sdz250.js';

const project = fileURLToPath(new URL('../', import.meta.url));
const templatePath = 'src/game.template.html';
const codecPath = 'src/sdz250.js';
const names = ['utf8Encode250', 'utf8Decode250', 'pack250', 'unpack250'];
const sources = Promise.all([templatePath, codecPath].map(file => readFile(join(project, file), 'utf8')));

test('canonical sources build deterministically and committed files are current', async () => {
  const [template, codec] = await sources;
  const first = renderGame(template, codec);
  const second = renderGame(template, codec);
  assert.deepEqual(second, first);
  assert.equal(await readFile(join(project, 'index.html'), 'utf8'), first.html);
  assert.deepEqual(await buildGame(project, { check: true }), first.manifest);
});

test('the ES module and emitted classic script retain all four codec bindings', async () => {
  const [, codec] = await sources;
  const fragment = renderGame('<script>\n' + marker + '</script>\n', codec).html;
  const object = runInNewContext(fragment.slice(9, -10) + '\n({' + names.join(',') + '})',
    { TextEncoder, TextDecoder });
  for (const name of names) assert.equal(typeof object[name], 'function');
  const text = '羽林🏸 café Ελληνικά'.repeat(10000);
  const bytes = utf8Encode250(text);
  assert.equal(utf8Decode250(bytes), text);
  assert.equal(pack250(text, bytes), object.pack250(text));
  assert.equal(unpack250(object.pack250(text)), text);
  assert.equal(object.unpack250(pack250(text)), text);
});

test('invalid markers and codec contract fail before generating output', async () => {
  const [template, codec] = await sources;
  assert.throws(() => renderGame(template.replace(marker, ''), codec), /exactly once/);
  assert.throws(() => renderGame(template.replace(marker, marker.repeat(2)), codec), /exactly once/);
  assert.throws(() => renderGame(template.replace(marker, 'function pack250(){}\n' + marker), codec), /already declares/);
  assert.throws(() => renderGame(template, '\ufeff' + codec), /without BOM/);
  assert.throws(() => renderGame(template.replaceAll('\n', '\r\n'), codec), /LF line endings/);
  assert.throws(() => renderGame(marker + template.replace(marker, ''), codec), /inside the classic script/);
  assert.throws(() => renderGame(template, codec.replace('function pack250(', 'function other(')), /declarations/);
  assert.throws(() => renderGame(template, codec.replace('const firstCode = 257;', 'const = 257;')), SyntaxError);
});

test('check mode detects a stale HTML, manifest and module without mutating them', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'shuttle-build-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, 'src'));
  const [template, codec] = await sources;
  await writeFile(join(dir, templatePath), template);
  await writeFile(join(dir, codecPath), codec);
  await assert.rejects(buildGame(dir, { check: true }), /index.html.*build-manifest.json/);
  await buildGame(dir);
  const html = join(dir, 'index.html');
  await writeFile(html, 'stale');
  await assert.rejects(buildGame(dir, { check: true }), /index.html/);
  assert.equal(await readFile(html, 'utf8'), 'stale');
  await buildGame(dir);
  const manifest = join(dir, 'build-manifest.json');
  await writeFile(manifest, '{}');
  await assert.rejects(buildGame(dir, { check: true }), /build-manifest.json/);
  await buildGame(dir);
  await writeFile(join(dir, codecPath), Buffer.from([0xc0, 0xaf, 0x0a]));
  await assert.rejects(buildGame(dir, { check: true }), { code: 'ERR_ENCODING_INVALID_ENCODED_DATA' });
  await writeFile(join(dir, codecPath), '// a module edit\n' + codec);
  await assert.rejects(buildGame(dir, { check: true }), /index.html.*build-manifest.json/);
  await buildGame(dir);
  await buildGame(dir, { check: true });
});
