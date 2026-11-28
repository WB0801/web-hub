import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, cp, readFile, writeFile, rm, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash, X509Certificate } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { startPreview } from '../tools/preview.mjs';
import { launchBrowser } from './browser-driver.mjs';

async function temporaryTLS(dir) {
  // Ephemeral key, never installed into the user or machine trust store.
  if (process.platform === 'win32') {
    const script = [
      "$ErrorActionPreference='Stop'",
      '$key=[Security.Cryptography.RSA]::Create(2048)',
      "$cert=[Security.Cryptography.X509Certificates.CertificateRequest]::new('CN=localhost',$key,'SHA256',[Security.Cryptography.RSASignaturePadding]::Pkcs1)",
      '$now=[DateTimeOffset]::UtcNow',
      '$issued=$cert.CreateSelfSigned($now.AddMinutes(-5),$now.AddDays(1))',
      "[Convert]::ToBase64String($issued.Export([Security.Cryptography.X509Certificates.X509ContentType]::Pfx,'temporary'))",
      '[Convert]::ToBase64String($issued.RawData)'
    ].join('\n');
    const pfx = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8' });
    const [bundle, leaf] = pfx.trim().split(/\s+/);
    return { tls: { pfx: Buffer.from(bundle, 'base64'), passphrase: 'temporary' },
      cert: Buffer.from(leaf, 'base64') };
  }
  const key = join(dir, 'key.pem'), cert = join(dir, 'cert.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
    '-subj', '/CN=localhost', '-keyout', key, '-out', cert], { stdio: 'pipe' });
  const leaf = await readFile(cert);
  return { tls: { key: await readFile(key), cert: leaf }, cert: leaf };
}

test('真实 HTTPS · 自动安装、断网、回退保护、半发布与保存后更新', { timeout: 90000 }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'shuttle-pwa-'));
  let browser, server;
  t.after(async () => {
    await browser?.close();
    await server?.close();
    await rm(dir, { recursive: true, force: true });
  });
  const root = fileURLToPath(new URL('../', import.meta.url));
  for (const name of await readdir(root)) {
    if (/^(index\.html|manifest\.webmanifest|sw\.js)$|\.(png|webp|svg)$/.test(name))
      await cp(join(root, name), join(dir, name));
  }
  const htmlPath = join(dir, 'index.html'), swPath = join(dir, 'sw.js');
  const [html, worker] = await Promise.all([readFile(htmlPath, 'utf8'), readFile(swPath, 'utf8')]);
  const version = /shuttle-dynasty-v([\d.]+)/.exec(worker)[1];
  const next = version.replace(/\d+$/, n => Number(n) + 1);
  const { tls, cert } = await temporaryTLS(dir);
  const publicKey = new X509Certificate(cert).publicKey.export({ format: 'der', type: 'spki' });
  server = await startPreview({ directory: dir, tls });
  browser = await launchBrowser({ trustedTestKey: createHash('sha256').update(publicKey).digest('base64') });
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(server.url);
  // Register through the game's load listener, including its HTTPS-only guard.
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const contents = await page.evaluate(async key => {
    const c = await caches.open(key);
    return (await c.keys()).map(r => new URL(r.url).pathname.split('/').at(-1));
  }, 'shuttle-dynasty-v' + version);
  for (const key of ['index.html','home-hero.webp','logo.svg','manifest.webmanifest']) assert.ok(contents.includes(key));
  await context.setOffline(true);
  assert.equal(await page.evaluate(() => fetch('./sw.js?sd-update-check=offline-probe').then(
    () => false, () => true)), true, 'the network-only update route must be offline');
  await page.reload();
  assert.equal(await page.evaluate(() => VERSION), version);
  assert.ok(await page.getByRole('button', { name: '开始新游戏' }).isVisible());
  await context.setOffline(false);
  // Alter only served copies. These version markers model deployment ordering.
  await writeFile(htmlPath, html.replace('const VERSION=\'' + version + '\'', "const VERSION='0.1.0'")
    .replace('const VERSION="' + version + '"', 'const VERSION="0.1.0"'));
  assert.match(await readFile(htmlPath, 'utf8'), /const VERSION=['"]0\.1\.0/);
  await page.reload();
  assert.equal(await page.evaluate(() => VERSION), version);
  await writeFile(htmlPath, html);
  await writeFile(swPath, worker.replace('shuttle-dynasty-v' + version, 'shuttle-dynasty-v' + next));
  await page.waitForFunction(() => !update289.checking);
  await page.evaluate(() => checkUpdate289(true));
  assert.deepEqual(await page.evaluate(() => [update289.target, update289.status.includes('尚未同步')]), [null, true]);
  await page.getByRole('button', { name: '开始新游戏' }).click();
  await page.locator('#pname').fill('更新回归');
  await page.locator('#founderCountry240').selectOption('MAS');
  await page.getByRole('button', { name: '开始羽球生涯' }).click();
  const created = await page.evaluate(() => S.created);
  await writeFile(htmlPath, html.replaceAll(version, next));
  await page.evaluate(() => checkUpdate289(true));
  assert.equal(await page.evaluate(() => update289.target), next);
  await page.locator('#sdUpdate289').getByRole('button', { name: '保存并更新' }).click();
  await page.waitForFunction(v => VERSION === v, next);
  await page.getByRole('button', { name: /继续游戏/ }).click();
  assert.deepEqual(await page.evaluate(() => [S.created, S.player.name, S.week]), [created, '更新回归', 1]);
  async function controllerVersion() {
    return page.evaluate(() => new Promise(ok => {
      const ch = new MessageChannel();
      const timeout = setTimeout(() => { ch.port1.close(); ok(null); }, 1000);
      ch.port1.onmessage = e => { clearTimeout(timeout); ch.port1.close(); ok(e.data.cache); };
      navigator.serviceWorker.controller?.postMessage({ type: 'SD_CACHE_VERSION' }, [ch.port2]);
    }));
  }
  const expected = 'shuttle-dynasty-v' + next;
  const deadline = Date.now() + 12000;
  let active = await controllerVersion();
  while (active !== expected && Date.now() < deadline) {
    await delay(150);
    active = await controllerVersion();
  }
  assert.equal(active, expected, 'controller after upgrade');
  const atTakeover = await page.evaluate(() => caches.keys());
  assert.ok(atTakeover.includes(expected));
  const oldName = 'shuttle-dynasty-v' + version;
  await context.setOffline(true);
  await page.reload();
  assert.equal(await page.evaluate(() => VERSION), next);
  const cleanupDeadline = Date.now() + 3000;
  let remaining = await page.evaluate(() => caches.keys());
  while (remaining.includes(oldName) && Date.now() < cleanupDeadline) {
    await delay(250);
    remaining = await page.evaluate(() => caches.keys());
  }
  const oldPaths = await page.evaluate(async key => {
    if (!await caches.has(key)) return [];
    return (await (await caches.open(key)).keys()).map(r => new URL(r.url).pathname);
  }, oldName);
  t.diagnostic('Caches at takeover / after offline reload: ' + JSON.stringify({ atTakeover, remaining, oldPaths }));
  await t.test('再次离线启动后清除旧缓存', () => assert.equal(remaining.includes(oldName), false));
  t.diagnostic('Chrome ' + browser.version() + '; cached ' + contents.length + ' core files; optional voice bank absent.');
});
