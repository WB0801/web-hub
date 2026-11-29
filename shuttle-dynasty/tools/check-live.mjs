// Read-only smoke check. The browser profile and its local site data are temporary.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from '../tests/browser-driver.mjs';

const url = 'https://wb0801.github.io/web-hub/shuttle-dynasty/';
const root = fileURLToPath(new URL('../', import.meta.url));
const browser = await launchBrowser();
try {
  const context = await browser.newContext();
  const p = await context.newPage();
  const response = await p.goto(url);
  assert.equal(response.status(), 200);
  await p.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 90000 });
  const title = await p.title();
  const manifest = await p.evaluate(async () => (await fetch('./manifest.webmanifest')).json());
  const core = {};
  for (const file of ['index.html','sw.js','manifest.webmanifest']) {
    const res = await context.request.get(url + file);
    assert.ok(res.ok());
    const body = await res.body();
    const sha = data => createHash('sha256').update(data).digest('hex');
    const git = execFileSync('git', ['show', 'HEAD:shuttle-dynasty/' + file], {cwd: root, maxBuffer: 4000000});
    core[file] = { bytes: body.length, sha256: sha(body), matchesHead: sha(body) === sha(git) };
    assert.ok(core[file].matchesHead, 'production differs from checked-out HEAD: ' + file);
  }
  const cache = await p.evaluate(async () => {
    const key = (await caches.keys()).find(k => k.startsWith('shuttle-dynasty-v'));
    const c = await caches.open(key);
    return { key, paths: (await c.keys()).map(r => new URL(r.url).pathname) };
  });
  for (const language of ['en','zh']) for (const gender of ['female','male']) for (const ext of ['json','wav']) {
    assert.ok(cache.paths.some(path => path.endsWith('/' + language + '-' + gender + '.' + ext)));
  }
  await context.setOffline(true);
  assert.equal(await p.evaluate(() => fetch('./sw.js?sd-update-check=offline-probe')
    .then(() => false, () => true)), true);
  await p.reload();
  assert.equal(await p.title(), title);
  assert.ok(await p.getByRole('button', {name:'开始新游戏'}).isVisible());
  const result = { url, title, browser: browser.version(), checkedUTC: new Date().toISOString(),
    manifest: { id: manifest.id, scope: manifest.scope }, core, cache, offlineMenu: true };
  const dir = new URL('../.artifacts/', import.meta.url);
  await mkdir(dir, { recursive: true });
  await writeFile(new URL('live.json', dir), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
} finally {
  await browser.close();
}
