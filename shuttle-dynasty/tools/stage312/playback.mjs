import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { cpus, platform, release } from 'node:os';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { launchBrowser } from '../../tests/browser-driver.mjs';
import { startPreview } from '../preview.mjs';
import { installPlaybackProbe } from './playback-hooks.mjs';

const safetyStage = process.argv.includes('--stage314');
const renderStage = process.argv.includes('--stage315');
const baselineCommit = renderStage ? 'a1797c1' :
  safetyStage ? 'f7b9045' : '3da80354b5e370190ead0955beae25604cf0f865';
const project = new URL('../../', import.meta.url);
const baseline = execFileSync('git', ['show', baselineCommit + ':shuttle-dynasty/index.html'], {
  cwd: fileURLToPath(project), maxBuffer: 8 * 1024 * 1024,
});
const candidate = await readFile(new URL('index.html', project));
const smoke = process.argv.includes('--smoke');
const stage = renderStage ? 'stage315' : safetyStage ? 'stage314' : 'stage312';
const output = new URL('.artifacts/' + stage + (smoke ? '/playback-smoke/' : '/playback/'), project);
const rounds = smoke ? 1 : Number(process.env.PLAYBACK_ROUNDS || 2);
const points = smoke ? 1 : safetyStage || renderStage ? 3 : 4;
assert.ok(Number.isInteger(rounds) && rounds > 0, 'PLAYBACK_ROUNDS must be a positive integer');

const scenarios = [
  ...[1, 2, 8].map(speed => ({ name: speed + 'x', action: 'play', speed, points, fixture: 'v2.9-team-live' })),
  { name: 'skip', action: 'skip', fixture: 'v2.9-team-live' },
  ...(renderStage ? [] : [
    { name: 'week', action: 'week', fixture: 'cross-season-after' },
    { name: 'found', action: 'found' },
  ]),
];
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const fixtures = Object.fromEntries(await Promise.all(
  ['v2.9-team-live', 'cross-season-after', 'v2.5-compressed'].map(async name => {
    const data = await readFile(new URL('tests/fixtures/stage311/' + name + '.packed.txt.gz', project));
    return [name, { content: gunzipSync(data).toString('utf8'), hash: digest(data) }];
  }),
));
const date = '2024-01-08T12:00:00Z';
await mkdir(output, { recursive: true });
const server = await startPreview();
const browser = await launchBrowser();
const evidence = {
  baselineCommit, startedUtc: new Date().toISOString(), smoke, rounds, points,
  machine: { platform: platform(), release: release(), cpu: cpus()[0]?.model },
  browser: browser.version(), node: process.version, viewport: { width: 1440, height: 900 },
  htmlSHA256: { baseline: digest(baseline), candidate: digest(candidate) },
  inputSHA256: Object.fromEntries(Object.entries(fixtures).map(([key, value]) => [key, value.hash])),
  fixedDate: date, observations: [], equivalence: [],
};

async function prepare(page, scenario) {
  await page.goto(server.url);
  if (scenario.fixture) {
    const raw = fixtures[scenario.fixture].content;
    const recovery = scenario.fixture === 'v2.9-team-live' ? fixtures['v2.5-compressed'].content : raw;
    await page.evaluate(({ raw, recovery }) => {
      localStorage.setItem(KEY, raw);
      // Historical fixtures ship a main save only. Use an older safe point
      // for the same career in the match, and a current safe point for week advancement.
      localStorage.setItem(BACKUP19, recovery);
    }, { raw, recovery });
    await page.reload();
    await page.getByRole('button', { name: /继续游戏/ }).click();
  } else {
    await page.getByRole('button', { name: '开始新游戏' }).click();
    await page.locator('#pname').fill('重放基线');
    await page.locator('#founderCountry240').selectOption('MAS');
    await page.getByRole('button', { name: '开始羽球生涯' }).click();
    await page.evaluate(() => {
      // World generation and save are real. The champion requirement is
      // constructed to put both runs at precisely the same entry point.
      S.champion = true;
      S.trophies = 1;
      const draft = draft240();
      draft.short = 'TEST';
      draft.region = 'KL';
    });
  }
  await page.evaluate(action => {
    setAudio231('muted', true);
    if (action === 'skip') {
      // Prepare the live interval without allowing an animation callback to
      // commit a rally. The measured action is the following Skip.
      resumeMatch();
      stopRun();
    }
  }, scenario.action);
}

async function perform(scenario, variant, round) {
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: evidence.viewport });
  try {
    const html = variant === 'baseline' ? baseline : candidate;
    await context.route(server.url, route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    // Fix the career's calendar and implicit founder seed only. Leave
    // requestAnimationFrame, timers and performance.now entirely native.
    await page.addInitScript(fixedDate => {
      const instant = Date.parse(fixedDate);
      globalThis.Date = new Proxy(Date, {
        construct(target, args, newTarget) {
          return Reflect.construct(target, args.length ? args : [instant], newTarget);
        },
        apply(target) {
          return new target(instant).toString();
        },
        get(target, key, receiver) {
          return key === 'now' ? () => instant : Reflect.get(target, key, receiver);
        },
      });
    }, date);
    await prepare(page, scenario);
    await page.evaluate(installPlaybackProbe, { render:renderStage });
    const before = await page.evaluate(() => playback312.snapshot());
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const timed = await page.evaluate(scenario => playback312.run(scenario), scenario);
    const after = await page.evaluate(() => playback312.snapshot());
    const screenshotName = round + '-' + scenario.name + '-' + variant + '.png';
    await page.screenshot({ path: fileURLToPath(new URL(screenshotName, output)) });
    await page.reload();
    await page.getByRole('button', { name: /继续游戏/ }).click();
    const resumed = await page.evaluate(() => ({
      week: S.week, seed: S.seed, cash: S.cash, rallies: S.match?.rallies ?? null,
      matchSeed: S.match?.seed ?? null, score: S.match?.score ?? null,
      queueCount: S.club ? cp14().queue.length : null,
    }));
    return { before, after, ...timed, resumed, errors, screenshotName };
  } finally {
    await context.close();
  }
}

function checkExpected(scenario, row) {
  assert.deepEqual(row.errors, [], 'browser errors');
  assert.ok(row.saves.length > 0, 'at least one save must be timed');
  assert.ok(row.saves.every(save => !save.failed), 'every save must succeed');
  assert.ok(row.writes.every(write => write.success), 'every storage write must succeed');
  if (renderStage) assert.ok(row.courtFrames.length > 0, 'at least one court frame must be timed');
  assert.equal(row.resumed.week, row.after.week);
  assert.equal(row.resumed.seed, row.after.seed);
  assert.equal(row.resumed.cash, row.after.cash);
  assert.equal(row.resumed.queueCount, row.after.queueCount);
  assert.equal(row.resumed.rallies, row.after.match?.rallies ?? null);
  assert.equal(row.resumed.matchSeed, row.after.match?.seed ?? null);
  assert.deepEqual(row.resumed.score, row.after.match?.score ?? null);
  assert.equal(row.after.ledgerBalance, row.after.cash, 'ledger closes to cash');
  if (scenario.action === 'play' || scenario.action === 'skip') {
    assert.ok(row.before.recovery.hash, 'a valid recovery point is available before the match');
    assert.equal(row.after.recovery.hash, row.before.recovery.hash);
    assert.equal(row.after.queueHash, row.before.queueHash);
    assert.equal(row.after.ledgerHash, row.before.ledgerHash);
  }
  if (scenario.action === 'play') {
    const rallies = row.before.match.rallies;
    assert.equal(row.after.match.rallies - rallies, scenario.points);
    assert.deepEqual(row.saves.map(save => save.match.rallies),
      Array.from({ length: scenario.points + 1 }, (_, i) => rallies + i));
    assert.deepEqual(row.writes.map(write => write.kind), row.saves.map(() => 'primary'));
  } else if (scenario.action === 'skip') {
    assert.ok(row.after.match.rallies > row.before.match.rallies);
    assert.ok(['break', 'done'].includes(row.after.match.phase));
    assert.deepEqual(row.writes.map(write => write.kind), ['primary']);
  } else {
    assert.equal(row.after.recovery.week, row.after.week);
    assert.equal(row.after.primary.week, row.after.week);
    if (scenario.action === 'week') {
      assert.equal(row.after.week, row.before.week + 1);
      assert.notEqual(row.after.recovery.hash, row.before.recovery.hash);
    } else {
      assert.equal(row.before.aiTeams, null);
      assert.equal(row.after.aiTeams, 120);
    }
  }
}

const comparable = row => ({
  before: row.before, after: row.after, resumed: row.resumed,
  saves: row.saves.map(({ match, week, failed }) => ({ match, week, failed })),
  writes: row.writes.map(({ kind, success }) => ({ kind, success })),
});

function distribution(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  return n ? {
    n, medianMs: (sorted[Math.floor((n - 1) / 2)] + sorted[Math.floor(n / 2)]) / 2,
    p95Ms: sorted[Math.ceil(n * 0.95) - 1], maxMs: sorted[n - 1],
  } : { n };
}
function summarize() {
  return scenarios.flatMap(scenario => ['baseline', 'candidate'].map(variant => {
    const rows = evidence.observations.filter(row => row.name === scenario.name && row.variant === variant);
    const gaps = rows.flatMap(row => row.frames.map(frame => frame.gapMs));
    const draws = rows.flatMap(row => row.courtFrames ?? []);
    return {
      scenario: scenario.name, variant, trials: rows.length,
      action: distribution(rows.map(row => row.durationMs)),
      save: distribution(rows.flatMap(row => row.saves.map(save => save.durationMs))),
      pointSave: distribution(scenario.action === 'play' ? rows.flatMap(row => row.saves.filter(save =>
        save.match.rallies > row.before.match.rallies).map(save => save.durationMs)) : []),
      primaryWrite: distribution(rows.flatMap(row => row.writes.filter(write =>
        write.kind === 'primary').map(write => write.durationMs))),
      recoveryWrite: distribution(rows.flatMap(row => row.writes.filter(write =>
        write.kind === 'recovery').map(write => write.durationMs))),
      baselineCheck: distribution(rows.flatMap(row => row.baselineChecks ?? [])),
      ...(renderStage ? {
        frameExtract: distribution(draws.map(frame => frame.extractMs)),
        canvasAndBridge: distribution(draws.map(frame => frame.drawAndBridgeMs)),
        canvasPaint: distribution(draws.flatMap(frame => frame.paintMs === undefined ? [] : [frame.paintMs])),
        totalDraw: distribution(draws.map(frame => frame.totalMs)),
      } : {}),
      longTask: distribution(rows.flatMap(row => row.longTasks.map(task => task.durationMs))),
      frameGap: distribution(gaps),
      framesOver50Ms: gaps.filter(gap => gap > 50).length,
      framesOver100Ms: gaps.filter(gap => gap > 100).length,
      saveOverlappingLongTaskCount: rows.flatMap(row => row.longTasks.filter(task => row.saves.some(save =>
        task.startMs < save.atMs + save.durationMs && task.startMs + task.durationMs > save.atMs))).length,
      saveCount: rows.map(row => row.saves.length),
      primaryWriteCount: rows.map(row => row.writes.filter(write => write.kind === 'primary').length),
      recoveryWriteCount: rows.map(row => row.writes.filter(write => write.kind === 'recovery').length),
      scoredRallies: rows.map(row => (row.after.match?.rallies ?? 0) - (row.before.match?.rallies ?? 0)),
    };
  }));
}

try {
  for (let round = 1; round <= rounds; round++) {
    for (const [index, scenario] of scenarios.entries()) {
      const trial = {};
      const order = (round + index) % 2 ? ['baseline', 'candidate'] : ['candidate', 'baseline'];
      for (const variant of order) {
        const row = await perform(scenario, variant, round);
        trial[variant] = row;
        evidence.observations.push({ name: scenario.name, variant, round, ...row });
        checkExpected(scenario, row);
        console.log(round, scenario.name, variant, row.durationMs.toFixed(1) + ' ms', row.saves.length, 'saves');
        await writeFile(new URL('raw.json', output), JSON.stringify(evidence, null, 2));
      }
      assert.deepEqual(comparable(trial.baseline), comparable(trial.candidate),
        scenario.name + ' state or save sequence differs');
      evidence.equivalence.push({ round, scenario: scenario.name, equal: true });
    }
  }
  evidence.complete = true;
} catch (error) {
  evidence.failure = error.message;
  throw error;
} finally {
  await writeFile(new URL('raw.json', output), JSON.stringify(evidence, null, 2));
  await writeFile(new URL('summary.json', output), JSON.stringify(summarize(), null, 2));
  await browser.close();
  await server.close();
}
