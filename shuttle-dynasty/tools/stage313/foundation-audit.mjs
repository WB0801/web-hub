import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from '../../tests/browser-driver.mjs';
import { startPreview } from '../preview.mjs';

const out = new URL('../../.artifacts/stage313/foundation/', import.meta.url);
const date = '2024-01-08T12:00:00Z';
const seed = 31301;
const digest = raw => raw === null ? null : createHash('sha256').update(raw).digest('hex');
const describe = ({ state, primary, recovery, ...rest }) => ({
  ...rest, stateSHA256: digest(state), primarySHA256: digest(primary), recoverySHA256: digest(recovery),
});
await mkdir(out, { recursive: true });
const server = await startPreview();
let browser;
try {
  browser = await launchBrowser();
  const source = await fetch(server.url).then(response => {
    assert.equal(response.status, 200);
    return response.arrayBuffer();
  });
  async function withPage(run) {
    const context = await browser.newContext({ viewport: { width:1440, height:900 }, serviceWorkers: 'block' });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.clock.setFixedTime(new Date(date));
      await page.goto(server.url);
      const result = await run(page);
      assert.deepEqual(errors, []);
      return result;
    } finally {
      await context.close();
    }
  }

  // Retain the exact stored strings for later fresh-page reloads.
  function install(failEveryPrimary) {
    const calls = [];
    let current = null;
    const set = Storage.prototype.setItem;
    const remove = Storage.prototype.removeItem;
    const originalSave = save;
    const describeState = d => ({
      week: d.week, seed: d.seed, created: d.created, cash: d.cash,
      founderTrophies: d.player.trophies ?? null,
      club: d.club?.name ?? null, confirmedDraft: !!d.clubDraft240?.confirmed,
      teams: d.club?.comp14?.teams.length ?? 0,
      aiPlayers: d.club?.comp14?.teams.reduce((n, team) => n + team.roster.length, 0) ?? 0,
      market: d.club?.market.length ?? 0,
      business: !!d.club?.business16, life: !!d.club?.life17, country: d.club?.countryRules266 ?? null,
      expanded: d.club?.comp14?.world270 ?? null, preseason: d.club?.comp14?.history271 ?? null,
      rankWeek: d.rankArchive260?.lastWeek ?? null, rankUnits: Object.keys(d.rankArchive260?.units ?? {}).length,
    });
    const describeStored = raw => raw ? describeState(JSON.parse(unpack250(raw))) : null;
    const capture = () => {
      const primary = localStorage.getItem(KEY), recovery = localStorage.getItem(BACKUP19);
      return {
        state: JSON.stringify(S), primary, recovery, view,
        saveError, backupWeek: backupWeek19, recoveryLimited: backupLimited276,
        memory: S ? describeState(S) : null,
        stored: describeStored(primary), recoveryStored: describeStored(recovery),
        toast: document.getElementById('toast').textContent,
      };
    };
    const keyLabel = key => key === KEY ? 'primary' : key === BACKUP19 ? 'recovery' : null;
    Storage.prototype.setItem = function(key, value) {
      const name = this === localStorage && keyLabel(key);
      if (!current || !name) return set.call(this, key, value);
      const write = { operation: 'set', key: name, units: value.length, outcome: 'ok' };
      current.writes.push(write);
      try {
        if (failEveryPrimary && name === 'primary') throw new DOMException('QA forced quota', 'QuotaExceededError');
        return set.call(this, key, value);
      } catch (error) {
        write.outcome = error.name;
        throw error;
      }
    };
    Storage.prototype.removeItem = function(key) {
      const name = this === localStorage && keyLabel(key);
      if (!current || !name) return remove.call(this, key);
      current.writes.push({ operation:'remove', key:name });
      return remove.call(this, key);
    };
    save = function(...args) {
      const parent = current;
      const entry = { number: calls.length + 1, stack: new Error().stack.split('\n').slice(2), writes:[] };
      calls.push(entry);
      current = entry;
      try {
        return originalSave.apply(this, args);
      } finally {
        entry.saveError = saveError;
        entry.primary = localStorage.getItem(KEY);
        entry.recovery = localStorage.getItem(BACKUP19);
        current = parent;
      }
    };
    window.foundationAudit313 = {
      capture,
      readings: () => ({ calls: calls.map(entry => ({
        ...entry, stored:describeStored(entry.primary), recoveryStored:describeStored(entry.recovery),
      })), end: capture() }),
    };
  }

  async function found(failEveryPrimary) {
    return withPage(async page => {
      // Precondition only. The test starts at a deterministic qualified founder, then uses the real confirm button.
      await page.evaluate(seed => {
        createGame({ name:'建队审计', age:18, gender:'男', hand:'右手',
          style:'balanced', country:'MAS', region:'KL' }, seed);
        S.champion = true;
        S.trophies = 1;
        draft240().short = 'AUDIT';
        render();
      }, seed);
      await page.evaluate(install, failEveryPrimary);
      const before = await page.evaluate(() => foundationAudit313.capture());
      await page.locator('#found240confirm').click();
      const final = await page.evaluate(() => foundationAudit313.readings());
      if (!failEveryPrimary) await page.screenshot({ path:fileURLToPath(new URL('founded.png', out)) });
      return { before, ...final };
    });
  }
  async function resume(primary, recovery) {
    return withPage(async page => {
      await page.evaluate(({ primary, recovery }) => {
        if (primary !== null) localStorage.setItem(KEY, primary);
        if (recovery !== null) localStorage.setItem(BACKUP19, recovery);
      }, {primary,recovery});
      await page.reload();
      await page.evaluate(install, false);
      const restored = await page.evaluate(() => foundationAudit313.capture());
      await page.getByRole('button', {name:/继续游戏/}).click();
      const continued = await page.evaluate(() => foundationAudit313.capture());
      return { restored:describe(restored), continued:describe(continued) };
    });
  }

  const clean = await found(false);
  const quota = await found(true);
  assert.equal(clean.calls.length, 8);
  assert.equal(clean.end.memory.teams, 120);
  assert.equal(clean.end.memory.cash, 18000);
  assert.equal(clean.calls.filter(row => row.saveError).length, 0);
  assert.equal(clean.calls.flatMap(row => row.writes).length, 8);
  assert.equal(clean.calls.every(row => row.writes.length === 1 && row.writes[0].key === 'primary'), true);
  assert.equal(clean.end.recovery, clean.before.recovery);
  assert.equal(quota.calls.length, clean.calls.length);
  assert.equal(quota.calls.every(row => row.saveError), true);
  assert.equal(quota.end.memory.teams, 120);
  assert.equal(quota.end.primary, quota.before.primary);
  assert.equal(quota.end.recovery, quota.before.recovery);

  const persisted = [];
  for (const entry of clean.calls) {
    const result = await resume(entry.primary, entry.recovery);
    persisted.push({
      afterSave: entry.number, ...result,
      equalMemoryToFinal: result.continued.stateSHA256 === digest(clean.end.state),
      equalPrimaryToFinal: result.continued.primarySHA256 === digest(clean.end.primary),
    });
  }
  const failedReload = await resume(quota.end.primary, quota.end.recovery);
  const renderAgain = await withPage(async page => {
    await page.evaluate(({primary,recovery}) => {
      localStorage.setItem(KEY, primary);
      localStorage.setItem(BACKUP19, recovery);
    }, {primary:clean.end.primary,recovery:clean.end.recovery});
    await page.reload();
    await page.getByRole('button', {name:/继续游戏/}).click();
    await page.evaluate(install, false);
    await page.evaluate(() => render());
    return page.evaluate(() => foundationAudit313.readings().calls.length);
  });
  assert.equal(renderAgain, 0);
  function compact({before, calls, end}) {
    return { before:describe(before), end:describe(end), calls:calls.map(({primary,recovery,...call}) => ({
      ...call, primarySHA256:digest(primary), recoverySHA256:digest(recovery),
    })) };
  }
  const result = {
    browser:browser.version(), generatedAt:new Date().toISOString(),
    htmlSHA256:digest(Buffer.from(source)), fixedDate:date, seed,
    normal:compact(clean), allPrimaryWritesFail:compact(quota), persisted, failedReload, renderAgain,
  };
  await writeFile(new URL('raw.json',out), JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify({
    browser:result.browser, htmlSHA256:result.htmlSHA256, saves:clean.calls.length,
    distinctPrimaryValues:new Set(clean.calls.map(row => digest(row.primary))).size,
    quotaFinalError:quota.end.saveError, quotaUIToast:quota.end.toast,
    restored: persisted.map(row => ({
      afterSave:row.afterSave, teams:row.continued.memory.teams,
      cash:row.continued.memory.cash, seed:row.continued.memory.seed,
      equalMemoryToFinal:row.equalMemoryToFinal, equalPrimaryToFinal:row.equalPrimaryToFinal,
    })),
  }, null, 2));
} finally {
  await browser?.close();
  await server.close();
}
