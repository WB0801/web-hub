import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Script } from 'node:vm';
import { startPreview } from '../tools/preview.mjs';

const source = name => readFile(new URL('../' + name, import.meta.url), 'utf8');
test('入口脚本语法、版本、清单和工作线程必需资源可达', async t => {
  const server = await startPreview();
  t.after(server.close);
  const [html, worker, manifest] = await Promise.all([source('index.html'), source('sw.js'),
    source('manifest.webmanifest').then(JSON.parse)]);
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
  assert.ok(scripts.length > 0);
  for (const [, code] of scripts) new Script(code);
  new Script(worker);
  const version = /\bconst VERSION\s*=\s*['"]([\d.]+)['"]/.exec(html)[1];
  const pkg = JSON.parse(await source('package.json'));
  const lock = JSON.parse(await source('package-lock.json'));
  assert.equal(version, '3.1.1');
  assert.deepEqual([pkg.version, lock.version, lock.packages[''].version], [version, version, version]);
  assert.ok(html.includes('Shuttle Dynasty V' + version + '</title>'));
  assert.ok(html.includes('class="version91">V' + version + '</small>'));
  assert.ok(worker.includes("CACHE='shuttle-dynasty-v" + version + "'"));
  assert.deepEqual([manifest.id, manifest.start_url, manifest.scope], ['./', './', './']);
  const list = /const FILES=\[([^\]]+)\]/.exec(worker)[1];
  const paths = [...list.matchAll(/'([^']+)'/g)].map(hit => hit[1]);
  for (const path of new Set(['', 'sw.js', ...paths, ...manifest.icons.map(icon => icon.src)])) {
    const res = await fetch(new URL(path, server.url));
    assert.equal(res.status, 200, path);
    assert.ok((await res.arrayBuffer()).byteLength > 0, path);
  }
  assert.equal((await fetch(new URL('tests/static.test.mjs', server.url))).status, 404);
});
