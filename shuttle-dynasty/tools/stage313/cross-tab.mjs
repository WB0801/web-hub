import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { launchBrowser } from '../../tests/browser-driver.mjs';
import { startPreview } from '../preview.mjs';

const output = new URL('../../.artifacts/stage313/cross-tab/', import.meta.url);
const fixture = 'cross-season-after.packed.txt.gz';
const archived = await readFile(new URL('../../tests/fixtures/stage311/' + fixture, import.meta.url));
const packed = gunzipSync(archived).toString('utf8');
const sourceBytes = await readFile(new URL('../../index.html', import.meta.url));
const fixedTime = '2026-01-03T12:00:00.000Z';
const digest = data => createHash('sha256').update(data).digest('hex');

function installProbe() {
  const changes = [];
  function summary(state) {
    if (!state) return null;
    const founder = state.club?.roster?.find(player => player.id === 'p1');
    return {
      version: state.version, created: state.created, player: state.player?.name ?? null,
      week: state.week, seed: state.seed, cash: state.cash, intensity: founder?.intensity ?? state.intensity,
      games: state.match?.rallies ?? null, queue: state.club?.comp14?.queue?.length ?? null,
      ledgerRows: state.club?.business16?.records?.length ?? null,
      lastLedgerEntry: state.club?.business16?.records?.at(-1) ?? null
    };
  }
  async function slot(key) {
    const value = localStorage.getItem(key);
    if (!value) return null;
    const bytes = new TextEncoder().encode(value);
    const fingerprint = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
      byte => byte.toString(16).padStart(2, '0')).join('');
    return { key, sha256: fingerprint, units: value.length, state: summary(JSON.parse(unpack250(value))) };
  }
  window.addEventListener('storage', event => {
    if (event.storageArea !== localStorage || (event.key !== KEY && event.key !== BACKUP19)) return;
    changes.push({ key: event.key, oldUnits: event.oldValue?.length ?? 0,
      newUnits: event.newValue?.length ?? 0, url: event.url });
  });
  window.crossTab313 = {
    changes,
    async snapshot() {
      const memory = summary(S);
      const backupWeek = backupWeek19;
      return { memory, backupWeek, primary: await slot(KEY), recovery: await slot(BACKUP19),
        changes: changes.slice(), error: saveError };
    }
  };
}

await mkdir(output, { recursive: true });
const preview = await startPreview();
let browser;
const results = {
  observedAt: new Date().toISOString(), fixedTime, origin: new URL(preview.url).origin,
  browser: null, node: process.version, fixture, fixtureSHA256: digest(archived),
  htmlSHA256: digest(sourceBytes), cases: {}
};

async function pairedPages() {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const a = await context.newPage();
  const b = await context.newPage();
  for (const tab of [a, b]) await tab.clock.setFixedTime(new Date(fixedTime));
  await a.goto(preview.url);
  await a.evaluate(value => {
    // A single safe start at the selected week, shared by both tabs.
    localStorage.setItem(KEY, value);
    localStorage.setItem(BACKUP19, value);
  }, packed);
  await a.reload();
  await b.goto(preview.url);
  for (const tab of [a, b]) {
    await tab.getByRole('button', { name: /继续游戏/ }).click();
    await tab.evaluate(installProbe);
  }
  assert.equal(new URL(a.url()).origin, new URL(b.url()).origin);
  return { context, a, b };
}

const snapshot = tab => tab.evaluate(() => crossTab313.snapshot());

async function changeTraining(tab) {
  const intensity = tab.locator("select[onchange*=\"'intensity'\"]").first();
  const value = await intensity.inputValue();
  await intensity.selectOption(value === 'hard' ? 'light' : 'hard');
}

async function sameCareer() {
  const { context, a, b } = await pairedPages();
  try {
    await b.evaluate(() => go('training'));
    const before = { a: await snapshot(a), b: await snapshot(b) };
    assert.equal(before.a.memory.week, 53);
    assert.deepEqual(before.a.memory, before.b.memory);
    assert.equal(before.b.backupWeek, 53);

    await a.getByRole('button', { name: /推进本周/ }).click();
    await b.waitForFunction(() => crossTab313.changes.length >= 2);
    const latest = { a: await snapshot(a), b: await snapshot(b) };
    assert.equal(latest.a.memory.week, 54);
    assert.equal(latest.a.primary.state.week, 54);
    assert.equal(latest.a.recovery.state.week, 54);
    assert.equal(latest.a.primary.sha256, latest.a.recovery.sha256);
    assert.notEqual(latest.a.memory.seed, before.a.memory.seed);
    assert.notEqual(latest.a.memory.cash, before.a.memory.cash);
    assert.ok(latest.a.memory.ledgerRows > before.a.memory.ledgerRows);
    assert.deepEqual(latest.b.memory, before.b.memory);

    // A same-week operation that saves the in-memory career via the real game path.
    await changeTraining(b);
    await a.waitForFunction(() => crossTab313.changes.some(event => event.key === KEY));
    const overwritten = { a: await snapshot(a), b: await snapshot(b) };
    assert.equal(overwritten.a.memory.week, 54);
    assert.equal(overwritten.b.primary.state.week, 53);
    assert.equal(overwritten.b.primary.state.seed, before.b.memory.seed);
    assert.equal(overwritten.b.primary.state.cash, before.b.memory.cash);
    assert.notEqual(overwritten.b.primary.state.intensity, before.b.memory.intensity);
    assert.equal(overwritten.b.recovery.sha256, latest.a.recovery.sha256);
    assert.equal(overwritten.b.error, false);

    // The normal startup prefers the readable stale main slot over newer recovery.
    await b.reload();
    await b.getByRole('button', { name: /继续游戏/ }).click();
    await b.evaluate(installProbe);
    const reloaded = await snapshot(b);
    assert.equal(reloaded.memory.week, 53);
    assert.equal(reloaded.memory.seed, before.b.memory.seed);
    assert.equal(reloaded.memory.cash, before.b.memory.cash);
    assert.equal(reloaded.backupWeek, 54);

    // After catching up by reloading, the next safe save sees 53 !== 54
    // and can also replace the remaining week-54 recovery.
    await b.evaluate(() => go('training'));
    assert.equal((await snapshot(b)).recovery.sha256, latest.a.recovery.sha256);
    await changeTraining(b);
    const bothLost = await snapshot(b);
    assert.equal(bothLost.primary.state.week, 53);
    assert.equal(bothLost.recovery.state.week, 53);
    assert.notEqual(bothLost.recovery.sha256, latest.a.recovery.sha256);
    return { before, latest, overwritten, reloaded, bothLost };
  } finally {
    await context.close();
  }
}

async function replacementBeforeUpdate() {
  const { context, a, b } = await pairedPages();
  try {
    const before = { a: await snapshot(a), b: await snapshot(b) };
    await b.evaluate(() => SDTest.createGame({
      name: '跨标签新生涯', gender: '女', age: 19, hand: '右手', style: 'control', country: 'MAS'
    }, 3132026));
    await a.waitForFunction(() => crossTab313.changes.length >= 2);
    const replaced = { a: await snapshot(a), b: await snapshot(b) };
    assert.equal(replaced.b.primary.state.player, '跨标签新生涯');
    assert.equal(replaced.b.recovery.state.player, '跨标签新生涯');
    assert.notEqual(replaced.b.primary.state.created, before.a.memory.created);
    assert.deepEqual(replaced.a.memory, before.a.memory);

    // Exercise only the local persistence check, without applying a release or a worker update.
    const acceptedByUpdate = await a.evaluate(() => persistForUpdate289());
    const overwritten = { a: await snapshot(a), b: await snapshot(b) };
    assert.equal(acceptedByUpdate, true);
    assert.equal(overwritten.a.primary.state.created, before.a.memory.created);
    assert.equal(overwritten.a.primary.state.seed, before.a.memory.seed);
    assert.equal(overwritten.a.primary.state.cash, before.a.memory.cash);
    assert.equal(overwritten.a.recovery.sha256, replaced.b.recovery.sha256);
    const same = await a.evaluate(() => sameCareer300(readSave19(KEY), readSave19(BACKUP19)));
    assert.equal(same, false);
    await b.reload();
    await b.getByRole('button', { name: /继续游戏/ }).click();
    await b.evaluate(installProbe);
    const reloaded = await snapshot(b);
    assert.equal(reloaded.memory.created, before.a.memory.created);
    assert.equal(reloaded.memory.week, 53);
    assert.equal(reloaded.recovery.state.created, replaced.b.recovery.state.created);
    return { before, replaced, acceptedByUpdate, overwritten, sameCareer: same, reloaded };
  } finally {
    await context.close();
  }
}

try {
  browser = await launchBrowser();
  results.browser = browser.version();
  results.cases.sameCareer = await sameCareer();
  results.cases.replacementBeforeUpdate = await replacementBeforeUpdate();
  results.complete = true;
  console.log('Same-career overwrite and mismatched recovery after stale update-save both reproduced.');
} catch (error) {
  results.failure = String(error.stack ?? error);
  throw error;
} finally {
  await writeFile(new URL('results.json', output), JSON.stringify(results, null, 2));
  await browser?.close();
  await preview.close();
}
