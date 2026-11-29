import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { startPreview } from '../tools/preview.mjs';
import { launchBrowser } from './browser-driver.mjs';

let browser, preview;
const fixture = async name => gunzipSync(await readFile(new URL(
  './fixtures/v1.9-' + name + '.json.gz', import.meta.url)));
const loadState = page => page.evaluate(() => SDTest.getState());
const stored = page => page.evaluate(() => [
  localStorage.getItem(KEY), localStorage.getItem(BACKUP19),
]);
const currentVersion = JSON.parse(await readFile(new URL('../package.json', import.meta.url))).version;

before(async () => {
  preview = await startPreview();
  browser = await launchBrowser();
});
after(async () => {
  await browser?.close();
  await preview?.close();
});

async function newPage(t) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  t.after(() => context.close());
  const page = await context.newPage();
  page.on('dialog', dialog => dialog.accept());
  await page.goto(preview.url);
  return page;
}

async function importFile(page, buffer, message) {
  await page.locator('#importfile').setInputFiles({
    name: 'career.json', mimeType: 'application/json', buffer,
  });
  await page.waitForFunction(text => document.querySelector('#importfile').value === ''
    && document.querySelector('#toast').textContent.includes(text), message);
}

async function exportFile(page, recovery = false) {
  const downloadReady = page.waitForEvent('download');
  await page.evaluate(recovery => recovery ? exportRecovery19() : exportSave(), recovery);
  const download = await downloadReady;
  const chunks = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  return { name: download.suggestedFilename(), raw: Buffer.concat(chunks) };
}

function assertLedger(state) {
  const business = state.club.business16;
  let balance = business.opening;
  for (const row of business.records) {
    balance += row.amount;
    assert.equal(row.balance, balance, row.label);
  }
  assert.equal(state.cash, balance);
}

test('V1.9 match loads at the same break and resumes in the current release', async t => {
  const page = await newPage(t);
  const raw = (await fixture('match')).toString();
  const old = JSON.parse(raw);
  assert.equal(old.version, '1.9');
  assert.equal(old.match.phase, 'break');
  await page.evaluate(raw => localStorage.setItem(KEY, raw), raw);
  await page.reload();
  await page.getByRole('button', { name: /继续游戏/ }).click();
  let resumed = await loadState(page);
  for (const key of ['created', 'week', 'cash', 'trophies', 'weekly', 'plan'])
    assert.deepEqual(resumed[key], old[key], key);
  for (const key of ['score', 'sets', 'games', 'phase', 'rallies', 'server', 'seed', 'fitness'])
    assert.deepEqual(resumed.match[key], old.match[key], key);
  assert.deepEqual(resumed.player.attrs, old.player.attrs);
  assert.deepEqual(resumed.match.players.map(p => p.id), old.match.players.map(p => p.id));
  assert.deepEqual(resumed.calendarLegacy256, [1]);
  assert.equal(resumed.calendarCutover256, old.week);
  await page.evaluate(() => {
    SDTest.resumeMatch();
    SDTest.skipInterval();
  });
  resumed = await loadState(page);
  assert.ok(resumed.match.rallies > old.match.rallies);
  assert.equal(resumed.version, currentVersion);
  await page.reload();
  assert.deepEqual((await loadState(page)).match.games, resumed.match.games);
});

test('V1.9 club file migrates, balances its first new week, and round-trips through JSON', async t => {
  const page = await newPage(t);
  const file = await fixture('club');
  const old = JSON.parse(file);
  assert.equal(old.club.comp14.teams.length, 32);
  assert.equal(old.cash, 18647);
  assertLedger(old);
  await importFile(page, file, '存档导入成功');
  let state = await loadState(page);
  for (const key of ['created', 'week', 'cash', 'trophies', 'champion'])
    assert.equal(state[key], old[key], key);
  assert.deepEqual(state.club.business16.records, old.club.business16.records);
  assert.deepEqual(state.club.business16.settled, old.club.business16.settled);
  assert.deepEqual(state.club.roster.map(p => p.id), old.club.roster.map(p => p.id));
  assert.equal(state.history.length, old.history.length);
  assert.equal(state.version, currentVersion);
  const [packed] = await stored(page);
  assert.ok(packed.startsWith('SDZ250:'));
  assert.equal(state.club.comp14.teams.length, 120);
  const profile = await page.evaluate(() => {
    const samples = [];
    for (let i = 0; i < 5; i++) {
      const start = performance.now();
      save();
      samples.push(Math.round(performance.now() - start));
      if (saveError) throw Error('Baseline save failed');
    }
    return { samplesMs: samples, jsonUnits: JSON.stringify(S).length, packedUnits: localStorage.getItem(KEY).length };
  });
  t.diagnostic('W10 migrated club, synchronous save() in real browser: ' + JSON.stringify(profile));
  const result = await page.evaluate(() => {
    const week = S.week, cash = S.cash, length = S.club.business16.records.length;
    const net = SDTest.budget16().net;
    const settled = SDTest.settle16();
    const retry = SDTest.settle16();
    return { week, cash, length, net, settled, retry };
  });
  state = await loadState(page);
  assert.equal(result.settled, true);
  assert.equal(result.retry, false);
  assert.equal(state.cash, result.cash + result.net);
  assert.equal(state.club.business16.settled.filter(w => w === result.week).length, 1);
  assert.ok(state.club.business16.records.length > result.length);
  assertLedger(state);

  const exported = await exportFile(page);
  assert.match(exported.name, /存档_W10\.json$/);
  const exportedState = JSON.parse(exported.raw);
  assertLedger(exportedState);
  const receiving = await newPage(t);
  await importFile(receiving, exported.raw, '存档导入成功');
  await receiving.reload();
  const reloaded = await loadState(receiving);
  assert.equal(reloaded.cash, state.cash);
  assert.equal(reloaded.created, old.created);
  assert.deepEqual(reloaded.club.business16.records, state.club.business16.records);
  assert.equal(await receiving.evaluate(() => SDTest.settle16()), false);
  assertLedger(reloaded);
  const backup = await exportFile(receiving, true);
  assert.match(backup.name, /恢复点_W10\.json$/);
  assert.equal(JSON.parse(backup.raw).cash, state.cash);
});

test('primary and recovery have distinct lifetimes, and a damaged primary falls back', async t => {
  const page = await newPage(t);
  await page.evaluate(() => {
    SDTest.createGame({ name: '恢复 QA', age: 19, hand: '右手', gender: '男', style: 'balanced' }, 7);
    SDTest.advanceWeek();
  });
  const safe = await loadState(page);
  await page.evaluate(() => setIntensity('hard'));
  const [primary, recovery] = await stored(page);
  assert.equal(JSON.parse(primary).intensity, 'hard');
  assert.equal(JSON.parse(recovery).intensity, safe.intensity);
  assert.equal(JSON.parse(recovery).week, safe.week);
  await page.evaluate(() => restoreRecovery19());
  assert.equal((await loadState(page)).intensity, safe.intensity);
  await page.evaluate(() => localStorage.setItem(KEY, '{truncated'));
  await page.reload();
  const recovered = await loadState(page);
  assert.equal(recovered.created, safe.created);
  assert.equal(recovered.week, safe.week);
  assert.equal(recovered.intensity, safe.intensity);
  await importFile(page, await fixture('match'), '存档导入成功');
  const [inProgress, recoveryAfterImport] = await stored(page);
  assert.ok(JSON.parse(inProgress).match);
  assert.equal(recoveryAfterImport, null);
});

test('a readable primary with a migration failure only falls back to its own career', async t => {
  const page = await newPage(t);
  const old = JSON.parse(await fixture('match'));
  // validSave accepts the history container, but its medal migration needs each row.
  const damaged = { ...old, history: [null] };
  assert.equal(await page.evaluate(d => !!SDTest.validSave(d), damaged), true);
  const setup = async backup => {
    await page.evaluate(([primary, recovery]) => {
      localStorage.setItem(KEY, JSON.stringify(primary));
      localStorage.setItem(BACKUP19, JSON.stringify(recovery));
    }, [damaged, backup]);
    await page.reload();
  };
  await setup({ ...old, created: '2024-02-01T12:00:00.000Z' });
  assert.equal(await loadState(page), null);
  assert.deepEqual(JSON.parse((await stored(page))[0]), damaged);
  await setup(old);
  assert.equal((await loadState(page)).created, old.created);
  assert.equal((await loadState(page)).match.phase, old.match.phase);
});

test('invalid JSON, invalid schema and a rejected primary write preserve the active career', async t => {
  const page = await newPage(t);
  await page.evaluate(() => SDTest.createGame({
    name: '原生涯 QA', age: 20, hand: '右手', gender: '女', style: 'control',
  }, 11));
  const disk = await stored(page);
  const state = await loadState(page);
  for (const invalid of ['{broken', JSON.stringify({ ...state, schema: 99 })]) {
    await importFile(page, Buffer.from(invalid), '存档格式不正确');
    assert.deepEqual(await stored(page), disk);
    assert.deepEqual(await loadState(page), state);
  }
  // Only this isolated page is fault-injected. The importer uses real browser storage.
  await page.evaluate(() => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === KEY) throw new DOMException('simulated full store', 'QuotaExceededError');
      return setItem.call(this, key, value);
    };
  });
  await importFile(page, await fixture('match'), '导入取消');
  assert.deepEqual(await stored(page), disk);
  assert.deepEqual(await loadState(page), state);
});

test('journal compaction carries exactly 250 retired transactions into the opening balance', async t => {
  const page = await newPage(t);
  await importFile(page, await fixture('club'), '存档导入成功');
  const initial = await loadState(page);
  const result = await page.evaluate(() => {
    const journal = S.club.business16;
    const n = 1501 - journal.records.length;
    let net = 0;
    // Exercise the real accounting function at its boundary with signed test entries.
    for (let i = 0; i < n; i++) {
      const change = i % 2 === 0 ? 3 : -1;
      ledger(change, 'QA流水 ' + i, 'other');
      net += change;
    }
    return { cash: S.cash, opening: journal.opening, rows: journal.records, net };
  });
  assert.equal(result.rows.length, 1251);
  assert.equal(result.cash, initial.cash + result.net);
  const retired = 250 - initial.club.business16.records.length;
  let carry = initial.cash;
  for (let i = 0; i < retired; i++) carry += i % 2 === 0 ? 3 : -1;
  assert.equal(result.opening, carry);
  assertLedger({ cash: result.cash, club: { business16: { opening: result.opening, records: result.rows } } });
});
