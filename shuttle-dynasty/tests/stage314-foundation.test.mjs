import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { after, before, test } from 'node:test';
import { launchBrowser } from './browser-driver.mjs';
import { renderGame } from '../tools/build.mjs';
import { startPreview } from '../tools/preview.mjs';

const fixedTime = new Date('2024-01-08T12:00:00Z');
const evidence = new URL('../.artifacts/stage314/foundation/', import.meta.url);
let preview;
let browser;
let inMemoryBuild;

before(async () => {
  if (process.env.FOUND_TEST_TEMPLATE === '1') {
    const files = ['game.template.html', 'sdz250.js', 'court-renderer.js', 'event-results.js', 'mobile-ui.css'];
    const sources = await Promise.all(files.map(file => readFile(new URL('../src/' + file, import.meta.url), 'utf8')));
    inMemoryBuild = renderGame(...sources).html;
  }
  await mkdir(evidence, { recursive: true });
  preview = await startPreview();
  browser = await launchBrowser();
});

after(async () => {
  await browser?.close();
  await preview?.close();
});

async function makeFoundingPage(t, seed, { faults = [], removeRecovery = false, rejectRecovery = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  t.after(() => context.close());
  if (inMemoryBuild) await context.route(preview.url, route => route.fulfill({
    status: 200, contentType: 'text/html; charset=utf-8', body: inMemoryBuild
  }));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.setFixedTime(fixedTime);
  await page.goto(preview.url);
  await page.evaluate(seed => {
    createGame({ name: '建队安全', age: 18, gender: '男', hand: '右手', style: 'balanced',
      country: 'MAS', region: 'KL' }, seed);
    S.champion = true;
    S.trophies = 1;
    draft240().short = 'TEST';
    save();
    render();
  }, seed);
  if (removeRecovery) {
    await page.evaluate(() => localStorage.removeItem(BACKUP19));
    await page.reload();
    await page.getByRole('button', { name: /继续游戏/ }).click();
  }
  const before = await readSlots(page);
  await page.evaluate(({ faults, rejectRecovery }) => {
    const originalSave = save;
    const originalSet = Storage.prototype.setItem;
    const originalRemove = Storage.prototype.removeItem;
    const calls = [];
    let current;
    let armed = true;
    save = function (...args) {
      const parent = current;
      const number = calls.length + 1;
      current = { number, stack: new Error().stack.split('\n').slice(2, 7), writes: [] };
      calls.push(current);
      try {
        const result = originalSave.apply(this, args);
        current.result = result;
        if (number >= 7 && result) current.completePersisted = unpack250(localStorage.getItem(KEY)) === JSON.stringify(S);
        return result;
      } finally {
        current.saveError = saveError;
        current = parent;
      }
    };
    function inject(storage, key, operation, value) {
      const slot = storage === localStorage && (key === KEY ? 'primary' : key === BACKUP19 ? 'recovery' : null);
      if (!current || !slot) return;
      const denied = armed && operation === 'set' && (
        (slot === 'primary' && (faults === 'all' || faults.includes(current.number))) ||
        (slot === 'recovery' && rejectRecovery)
      );
      current.writes.push({ slot, operation, units: value?.length ?? 0, denied });
      if (denied) throw new DOMException('Founding QA quota injection', 'QuotaExceededError');
    }
    Storage.prototype.setItem = function (key, value) {
      inject(this, key, 'set', value);
      return originalSet.call(this, key, value);
    };
    Storage.prototype.removeItem = function (key) {
      inject(this, key, 'remove');
      return originalRemove.call(this, key);
    };
    window.foundingProbe314 = { calls, allowWrites: () => { armed = false; } };
  }, { faults, rejectRecovery });
  await page.locator('#found240confirm').click();
  assert.deepEqual(errors, []);
  return { page, before };
}

function readSlots(page) {
  return page.evaluate(() => ({ primary: localStorage.getItem(KEY), recovery: localStorage.getItem(BACKUP19) }));
}

function inspect(page) {
  return page.evaluate(() => {
    const primary = localStorage.getItem(KEY);
    return {
      calls: foundingProbe314.calls,
      state: JSON.stringify(S),
      stored: primary ? unpack250(primary) : null,
      saveError,
      cash: S.cash,
      teams: S.club?.comp14.teams.length,
      toast: document.getElementById('toast').textContent
    };
  });
}

const success = '俱乐部正式成立！';
const warning = page => page.locator('#foundSaveWarning314');

for (const seed of [31401, 31402]) {
  test('foundation saves eight times and preserves recovery (seed ' + seed + ')', async t => {
    const { page, before } = await makeFoundingPage(t, seed);
    const result = await inspect(page);
    assert.equal(result.calls.length, 8);
    for (const call of result.calls) {
      assert.deepEqual(call.writes.map(write => [write.slot, write.operation, write.denied]), [['primary', 'set', false]]);
      assert.equal(call.saveError, false);
    }
    assert.equal(result.teams, 120);
    assert.equal(result.cash, 18000);
    assert.equal(result.calls[7].completePersisted, true);
    assert.equal(result.toast, success);
    assert.equal(await warning(page).count(), 0);
    assert.equal((await readSlots(page)).recovery, before.recovery);
    t.diagnostic(JSON.stringify({ seed, calls: result.calls.length, teams: result.teams }));
  });
}

test('seventh founding write may fail and the eighth confirms the complete state', async t => {
  const { page, before } = await makeFoundingPage(t, 31403, { faults: [7] });
  const result = await inspect(page);
  assert.equal(result.calls.length, 8);
  assert.equal(result.calls[6].saveError, true);
  assert.equal(result.calls[6].writes.filter(write => write.slot === 'primary' && write.denied).length, 2);
  assert.equal(result.calls[7].saveError, false);
  assert.equal(result.calls[7].completePersisted, true);
  assert.equal(result.toast, success);
  assert.equal((await readSlots(page)).recovery, before.recovery);
});

test('all failed writes protect disk, keep the finished club in memory and support export and retry', async t => {
  const { page, before } = await makeFoundingPage(t, 31404, { faults: 'all' });
  const result = await inspect(page);
  assert.equal(result.calls.length, 8);
  assert.equal(result.calls.every(call => call.saveError), true);
  assert.equal(result.calls.flatMap(call => call.writes).filter(write => write.slot === 'primary' && write.denied).length, 16);
  assert.equal(result.teams, 120);
  assert.equal(result.cash, 18000);
  assert.deepEqual(await readSlots(page), before);
  assert.notEqual(result.toast, success);
  assert.match(await warning(page).innerText(), /保存/);
  assert.equal(await page.getByText('球队成立 · 招募第一位搭档', { exact: true }).isVisible(), false);
  assert.equal(await warning(page).getByRole('button', { name: '重新载入' }).count(), 1);
  await page.screenshot({ path: fileURLToPath(new URL('unsaved.png', evidence)) });

  const downloaded = page.waitForEvent('download');
  await warning(page).getByRole('button', { name: '导出本页进度' }).click();
  const path = await (await downloaded).path();
  assert.deepEqual(JSON.parse(await readFile(path, 'utf8')), JSON.parse(result.state));
  assert.deepEqual(await readSlots(page), before);
  assert.equal((await inspect(page)).calls.length, 8, 'export must not retry storage');

  await page.evaluate(() => foundingProbe314.allowWrites());
  await warning(page).getByRole('button', { name: '重试保存' }).click();
  const retried = await inspect(page);
  assert.equal(retried.calls.length, 9);
  assert.equal(retried.calls[8].completePersisted, true);
  assert.equal(retried.saveError, false);
  assert.equal(retried.toast, success);
  assert.equal(await warning(page).count(), 0);
  await page.screenshot({ path: fileURLToPath(new URL('retry-saved.png', evidence)) });
  await page.reload();
  await page.getByRole('button', { name: /继续游戏/ }).click();
  assert.deepEqual(await page.evaluate(() => [S.cash, S.club.comp14.teams.length]), [18000, 120]);
});

test('missing recovery does not require removing a backup to retry the next save', async t => {
  const { page, before } = await makeFoundingPage(t, 31405, { faults: [7], removeRecovery: true, rejectRecovery: true });
  assert.equal(before.recovery, null);
  const result = await inspect(page);
  assert.equal(result.calls.length, 8);
  assert.equal(result.calls[6].saveError, true);
  assert.equal(result.calls[6].writes.filter(write => write.slot === 'primary').length, 1);
  assert.equal(result.calls[6].writes.some(write => write.operation === 'remove'), false);
  assert.equal(result.calls[7].completePersisted, true);
  assert.equal(result.toast, success);
});

test('failure to restore an evicted recovery is reported without pretending founding saved', async t => {
  const { page, before } = await makeFoundingPage(t, 31406, { faults: 'all', rejectRecovery: true });
  const result = await inspect(page);
  assert.ok(before.recovery);
  assert.deepEqual(await readSlots(page), { primary: before.primary, recovery: null });
  assert.equal(result.calls.length, 8);
  assert.deepEqual(result.calls[0].writes.map(write => [write.slot, write.operation, write.denied]), [
    ['primary', 'set', true], ['recovery', 'remove', false], ['primary', 'set', true], ['recovery', 'set', true]
  ]);
  assert.equal(result.teams, 120);
  assert.equal(result.saveError, true);
  assert.notEqual(result.toast, success);
  assert.match(await warning(page).innerText(), /保存/);
  await page.reload();
  await page.getByRole('button', { name: /继续游戏/ }).click();
  assert.equal(await page.locator('#found240confirm').count(), 1);
});
