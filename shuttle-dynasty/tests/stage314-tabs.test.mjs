import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { after, before, test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { launchBrowser } from './browser-driver.mjs';
import { startPreview } from '../tools/preview.mjs';

let browser, preview;
const fixedTime = new Date('2026-01-03T12:00:00.000Z');
const pageTimeout = 5000;
const matchFixture = new URL('./fixtures/stage311/v2.9-team-live.packed.txt.gz', import.meta.url);
const conflict = page => page.locator('#saveConflict314');
const project = fileURLToPath(new URL('../', import.meta.url));

before(async () => {
  preview = await startPreview();
  browser = await launchBrowser();
});
after(async () => {
  await browser?.close();
  await preview?.close();
});

async function paired(t, { oldSecond = false, suppressSecondStorage = false, packed } = {}) {
  const context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: true });
  t.after(() => context.close());
  const a = await context.newPage();
  const b = await context.newPage();
  for (const page of [a, b]) {
    page.setDefaultTimeout(pageTimeout);
    page.on('dialog', dialog => dialog.accept());
    await page.clock.setFixedTime(fixedTime);
  }
  if (oldSecond) {
    const code = execFileSync('git', ['show', 'f7b9045:shuttle-dynasty/index.html'], {
      cwd: project, maxBuffer: 4_000_000
    });
    await b.route(preview.url, route => route.fulfill({
      contentType: 'text/html; charset=utf-8', body: code
    }));
  }
  if (suppressSecondStorage) {
    await b.addInitScript(() => {
      // Simulate a page whose background event delivery has not caught up.
      addEventListener('storage', event => event.stopImmediatePropagation(), true);
    });
  }
  await a.goto(preview.url);
  if (packed) {
    await a.evaluate(value => {
      localStorage.setItem(KEY, value);
      localStorage.setItem(BACKUP19, value);
    }, packed);
    await a.reload();
    await continueCareer(a);
  } else {
    await a.evaluate(() => SDTest.createGame({
      name: '安全基线', gender: '女', age: 19, hand: '右手', style: 'control', country: 'MAS',
    }, 3142026));
  }
  await b.goto(preview.url);
  await continueCareer(b);
  assert.equal(new URL(a.url()).origin, new URL(b.url()).origin);
  return { context, a, b };
}

async function continueCareer(page) {
  await page.getByRole('button', { name: /继续游戏/ }).click();
}

async function slotSummary(page) {
  return page.evaluate(async () => {
    async function summarize(key) {
      const raw = localStorage.getItem(key);
      if (raw === null) return null;
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
      const sha = Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('');
      const s = JSON.parse(unpack250(raw));
      return { sha, created: s.created, name: s.player.name, week: s.week,
        seed: s.seed, cash: s.cash, intensity: s.intensity, rallies: s.match?.rallies ?? null };
    }
    return { main: await summarize(KEY), recovery: await summarize(BACKUP19) };
  });
}

async function waitForConflict(page) {
  await conflict(page).waitFor({ state: 'visible', timeout: pageTimeout });
}

async function upload(page, state) {
  await page.locator('#importfile').setInputFiles({
    name: 'audit-career.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(state)),
  });
  await page.waitForFunction(() => !document.getElementById('importfile').files?.length);
}

test('two current tabs protect the latest week and recovery from a stale page until reload', async t => {
  const { a, b } = await paired(t);
  const before = await slotSummary(a);
  await a.evaluate(() => advanceWeek());
  const latest = await slotSummary(a);
  assert.equal(latest.main.week, before.main.week + 1);
  assert.equal(latest.recovery.week, latest.main.week);
  await waitForConflict(b);
  assert.equal(await b.locator('#app').evaluate(app => app.inert), true);
  assert.equal(await b.evaluate(() => S.week), before.main.week);
  await b.evaluate(() => { S.cash += 314; save(); });
  assert.deepEqual(await slotSummary(b), latest);
  const navigation = b.waitForEvent('framenavigated', frame => frame === b.mainFrame());
  await conflict(b).getByRole('button', { name: /重新载入/ }).click();
  await navigation;
  await continueCareer(b);
  assert.equal(await b.evaluate(() => S.week), latest.main.week);
  assert.equal(await conflict(b).isVisible(), false);
  assert.equal(await b.locator('#app').evaluate(app => app.inert), false);
  await b.evaluate(() => setIntensity('hard'));
  assert.equal((await slotSummary(b)).main.intensity, 'hard');
});

test('same-week training conflict blocks ordinary, recovery, reset, import and update saves', async t => {
  const { a, b } = await paired(t);
  const original = await slotSummary(a);
  await a.evaluate(() => setIntensity('hard'));
  const latest = await slotSummary(a);
  assert.equal(latest.main.week, original.main.week);
  assert.equal(latest.main.created, original.main.created);
  assert.notEqual(latest.main.sha, original.main.sha);
  await waitForConflict(b);

  const previousMemory = await b.evaluate(() => JSON.stringify(S));
  const importCandidate = JSON.parse(previousMemory);
  importCandidate.cash += 10000;
  await upload(b, importCandidate);
  await b.evaluate(() => restoreRecovery19());
  await b.evaluate(() => resetGame());
  assert.equal(await b.evaluate(() => persistForUpdate289()), false);
  assert.equal(await b.evaluate(() => JSON.stringify(S)), previousMemory);
  await b.evaluate(() => { S.cash += 123; save(); });
  assert.deepEqual(await slotSummary(b), latest);
});

test('successful import replaces the career and the stale page cannot start a new one over it', async t => {
  const { a, b } = await paired(t);
  const prior = await slotSummary(a);
  const incoming = await a.evaluate(() => JSON.parse(JSON.stringify(S)));
  incoming.player.name = '外部导入新生涯';
  incoming.created = '2026-01-04T12:00:00.000Z';
  incoming.seed = 31442;
  await upload(a, incoming);
  const saved = await slotSummary(a);
  assert.equal(saved.main.name, incoming.player.name);
  assert.notEqual(saved.main.created, prior.main.created);
  await waitForConflict(b);
  await b.evaluate(() => SDTest.createGame({
    name: '陈旧页重开', gender: '男', age: 19, hand: '左手', style: 'attack', country: 'MAS',
  }, 31444));
  assert.equal(await b.evaluate(() => S.player.name), prior.main.name);
  assert.deepEqual(await slotSummary(b), saved);
});

test('the visibility recheck catches a missed event while a write precheck catches same-document external edits', async t => {
  const { a, b } = await paired(t, { suppressSecondStorage: true });
  await a.evaluate(() => setIntensity('hard'));
  const latest = await slotSummary(a);
  assert.equal(await conflict(b).isVisible(), false);
  await b.bringToFront();
  await b.evaluate(() => {
    // Chrome headless may keep all tabs visible. Dispatch the lifecycle event
    // to exercise the visible branch independently from the native storage event.
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await waitForConflict(b);
  assert.deepEqual(await slotSummary(b), latest);

  const checked = await a.evaluate(() => {
    const imported = JSON.parse(unpack250(localStorage.getItem(KEY)));
    imported.cash += 92;
    const external = JSON.stringify(imported);
    localStorage.setItem(KEY, external); // The source document receives no storage event.
    S.cash += 34;
    save();
    return {
      state: localStorage.getItem(KEY) === external,
      differentCash: S.cash !== imported.cash
    };
  });
  await waitForConflict(a);
  assert.deepEqual(checked, { state: true, differentCash: true });
});

test('a match conflict pauses live playback and can export the in-memory score without writes', async t => {
  const packed = gunzipSync(await readFile(matchFixture)).toString('utf8');
  const { a, b } = await paired(t, { packed });
  await b.evaluate(() => resumeMatch());
  assert.equal(await b.evaluate(() => run.playing), true);
  const before = await b.evaluate(() => ({ score: S.match.score, rallies: S.match.rallies, seed: S.match.seed }));
  await a.evaluate(() => {
    // This write stands for an external editor, bypassing A's game save guard.
    const changed = JSON.parse(unpack250(localStorage.getItem(KEY)));
    changed.match.score[0]++;
    changed.match.rallies++;
    changed.match.seed++;
    localStorage.setItem(KEY, pack250(JSON.stringify(changed)));
  });
  await waitForConflict(b);
  const stateAfterPause = await b.evaluate(() => ({
    score: S.match.score, rallies: S.match.rallies, seed: S.match.seed, playing: run.playing
  }));
  assert.deepEqual(stateAfterPause, { ...before, playing: false });
  const latest = await slotSummary(a);
  const download = b.waitForEvent('download');
  await conflict(b).getByRole('button', { name: /导出本页进度/ }).click();
  const file = await download;
  const exported = JSON.parse(await readFile(await file.path(), 'utf8'));
  assert.deepEqual(exported.match.score, before.score);
  assert.equal(exported.match.rallies, before.rallies);
  assert.equal(exported.match.seed, before.seed);
  assert.deepEqual(await slotSummary(b), latest);
  assert.equal(await b.evaluate(() => run.playing), false);
});

test('near-simultaneous browser writes are detected without promising atomic mutual exclusion', async t => {
  const { context, a, b } = await paired(t);
  await Promise.all([
    a.evaluate(() => setIntensity('hard')),
    b.evaluate(() => setIntensity('light')),
  ]);
  const recorded = await slotSummary(a);
  assert.ok(['hard', 'light'].includes(recorded.main.intensity));
  const [aStale, bStale] = await Promise.all([
    a.evaluate(() => S.intensity !== JSON.parse(unpack250(localStorage.getItem(KEY))).intensity),
    b.evaluate(() => S.intensity !== JSON.parse(unpack250(localStorage.getItem(KEY))).intensity)
  ]);
  assert.notEqual(aStale, bStale);
  const stale = aStale ? a : b;
  const latest = aStale ? b : a;
  await waitForConflict(stale);
  await latest.close();
  await stale.evaluate(() => { S.cash += 120; save(); });
  assert.deepEqual(await slotSummary(stale), recorded);
  await stale.close();
  const fresh = await context.newPage();
  await fresh.goto(preview.url);
  await continueCareer(fresh);
  assert.equal(await fresh.evaluate(() => S.intensity), recorded.main.intensity);
});

test('an old version may still write shared localStorage but the guarded page stops on detection', async t => {
  const { a, b } = await paired(t, { oldSecond: true });
  await a.evaluate(() => setIntensity('hard'));
  assert.equal((await slotSummary(a)).main.intensity, 'hard');
  await b.evaluate(() => setIntensity('light'));
  const legacy = await slotSummary(b);
  assert.equal(legacy.main.intensity, 'light');
  await waitForConflict(a);
  assert.equal(await a.evaluate(() => S.intensity), 'hard');
  await a.evaluate(() => { S.cash++; save(); });
  assert.deepEqual(await slotSummary(a), legacy);
});

for (const boundary of ['first quota error', 'quota retry error', 'after primary write']) {
  test(`prechecks stop writes if the baseline changes at ${boundary}`, async t => {
    const { a } = await paired(t);
    const result = await a.evaluate(boundary => {
      const set = Storage.prototype.setItem;
      const remove = Storage.prototype.removeItem;
      const external = JSON.parse(unpack250(localStorage.getItem(KEY)));
      external.cash += 800;
      const externalPrimary = JSON.stringify(external);
      external.cash += 200;
      const externalRecovery = JSON.stringify(external);
      const oldRecovery = localStorage.getItem(BACKUP19);
      let attempts = 0;
      let recoveryWrites = 0;
      let recoveryRemovals = 0;
      Storage.prototype.setItem = function(key, value) {
        if (key === BACKUP19) recoveryWrites++;
        if (key !== KEY) return set.call(this, key, value);
        attempts++;
        if (boundary === 'after primary write') {
          set.call(this, key, value);
          set.call(this, KEY, externalPrimary);
          return;
        }
        if (boundary === 'first quota error' || attempts === 2) {
          set.call(this, KEY, externalPrimary);
          if (boundary === 'quota retry error') set.call(this, BACKUP19, externalRecovery);
        }
        throw new DOMException('test quota', 'QuotaExceededError');
      };
      Storage.prototype.removeItem = function(key) {
        if (key === BACKUP19) recoveryRemovals++;
        return remove.call(this, key);
      };
      try {
        S.week++;
        save();
      } finally {
        Storage.prototype.setItem = set;
        Storage.prototype.removeItem = remove;
      }
      return {
        attempts, recoveryWrites, recoveryRemovals,
        primaryPreserved: localStorage.getItem(KEY) === externalPrimary,
        recoveryPreserved: localStorage.getItem(BACKUP19) === (
          boundary === 'quota retry error' ? externalRecovery : oldRecovery
        ),
      };
    }, boundary);
    await waitForConflict(a);
    assert.deepEqual(result, {
      attempts: boundary === 'quota retry error' ? 2 : 1,
      recoveryWrites: 0,
      recoveryRemovals: boundary === 'quota retry error' ? 1 : 0,
      primaryPreserved: true,
      recoveryPreserved: true
    });
  });
}
