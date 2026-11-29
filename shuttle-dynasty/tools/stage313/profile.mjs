import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { cpus, platform, release } from 'node:os';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { launchBrowser } from '../../tests/browser-driver.mjs';
import { startPreview } from '../preview.mjs';
import { installPlaybackProbe } from '../stage312/playback-hooks.mjs';
import { installSaveSegments } from './profile-hooks.mjs';

const project = new URL('../../', import.meta.url);
const baselineCommit = 'e35eedb366b41bed0b0c9c01734161ca072685aa';
const baseline = execFileSync('git', ['show', baselineCommit + ':shuttle-dynasty/index.html'], {
  cwd: fileURLToPath(project), maxBuffer: 4 * 1024 * 1024,
});
const candidate = await readFile(new URL('index.html', project));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const htmlSHA256 = { baseline: digest(baseline), candidate: digest(candidate) };
assert.ok(baseline.equals(candidate), 'Run the stage build first to produce canonical index.html');
const smoke = process.argv.includes('--smoke');
const output = new URL(smoke ? '.artifacts/stage313/performance/smoke/' : '.artifacts/stage313/performance/', project);
const rounds = smoke ? 1 : 2;
const scenarios = [
  { name: 'club-1x', action: 'play', speed: 1, points: smoke ? 1 : 3, fixture: 'v2.9-team-live' },
  { name: 'club-8x', action: 'play', speed: 8, points: smoke ? 1 : 4, fixture: 'v2.9-team-live' },
  { name: 'week-53-54', action: 'week', fixture: 'cross-season-after' },
];
const viewport = { width: 1440, height: 900 };
const fixtures = Object.fromEntries(await Promise.all(
  ['v2.9-team-live', 'cross-season-after', 'v2.5-compressed'].map(async name => {
    const data = await readFile(new URL('tests/fixtures/stage311/' + name + '.packed.txt.gz', project));
    return [name, { content: gunzipSync(data).toString('utf8'), hash: digest(data) }];
  }),
));

await mkdir(output, { recursive: true });
const server = await startPreview();
const browser = await launchBrowser();
const evidence = {
  baselineCommit, htmlSHA256, startedUtc: new Date().toISOString(),
  browser: browser.version(), node: process.version, viewport, rounds, smoke,
  machine: { platform: platform(), release: release(), cpu: cpus()[0]?.model },
  inputs: Object.fromEntries(Object.entries(fixtures).map(([key, value]) => [key, value.hash])),
  observations: [], compression: [], pairs: [],
};

async function withPage(variant, action) {
  const context = await browser.newContext({ viewport, serviceWorkers: 'block' });
  try {
    if (variant === 'baseline') {
      await context.route(server.url, route => route.fulfill({
        contentType: 'text/html; charset=utf-8', body: baseline,
      }));
    }
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const response = await page.goto(server.url);
    assert.equal(digest(await response.body()), htmlSHA256[variant], 'served HTML hash');
    const result = await action(page);
    assert.deepEqual(errors, [], 'browser errors');
    return result;
  } finally {
    await context.close();
  }
}

async function measureCompression(variant, round) {
  return withPage(variant, async page => {
    const numberOfSamples = smoke ? 2 : 8;
    const result = await page.evaluate(({ fixture, numberOfSamples }) => {
      const raw = unpack250(fixture);
      const bytes = utf8Encode250(raw);
      for (let warm = 0; warm < 3; warm++) pack250(raw, bytes);
      const samplesMs = [];
      let actual;
      for (let sample = 0; sample < numberOfSamples; sample++) {
        const start = performance.now();
        actual = pack250(raw, bytes);
        samplesMs.push(performance.now() - start);
      }
      return { samplesMs, rawUnits: raw.length, bytes: bytes.length, packedUnits: actual.length,
        identicalToFixture: actual === fixture, warmups: 3 };
    }, { fixture: fixtures['v2.9-team-live'].content, numberOfSamples });
    assert.ok(result.identicalToFixture, 'fixed historical compressed fixture');
    return { variant, round, ...result };
  });
}

async function measureAction(variant, round, scenario) {
  return withPage(variant, async page => {
    const raw = fixtures[scenario.fixture].content;
    const recovery = scenario.action === 'play' ? fixtures['v2.5-compressed'].content : raw;
    await page.evaluate(({ raw, recovery }) => {
      localStorage.setItem(KEY, raw);
      localStorage.setItem(BACKUP19, recovery);
    }, { raw, recovery });
    await page.reload();
    await page.getByRole('button', { name: /继续游戏/ }).click();
    await page.evaluate(() => setAudio231('muted', true));
    await page.evaluate(installPlaybackProbe);
    await page.evaluate(installSaveSegments);
    const before = await page.evaluate(() => playback312.snapshot());
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const timing = await page.evaluate(scenario => playback312.run(scenario), scenario);
    const segments = await page.evaluate(({beginMs, endMs}) => saveSegments313(beginMs, endMs), timing);
    const after = await page.evaluate(() => playback312.snapshot());
    const expectedSaves = scenario.action === 'play' ? scenario.points + 1 : 1;
    assert.equal(segments.saves.length, expectedSaves, 'nested save probe count');
    assert.equal(timing.saves.length, expectedSaves, 'game save probe count');
    for (const row of segments.saves) {
      assert.equal(row.failed, false);
      assert.equal(row.serializeCalls, 1);
      assert.equal(row.encodeCalls, 1);
      assert.equal(row.packCalls, 1);
      assert.equal(row.packEncodeCalls, 0, 'packing must reuse UTF-8 bytes');
      assert.equal(row.primaryCalls, 1);
      assert.equal(row.recoveryCalls, scenario.action === 'week' ? 1 : 0);
    }
    const names = segments.visuals.map(row => row.name);
    if (scenario.action === 'play') {
      assert.equal(after.match.rallies - before.match.rallies, scenario.points);
      assert.ok(names.includes('refreshLive') && names.includes('drawCourt'), 'both visual probes must run');
      assert.equal(after.recovery.hash, before.recovery.hash);
    } else {
      assert.equal(after.week, before.week + 1);
      assert.equal(after.recovery.week, after.week);
    }
    const screenshot = round + '-' + scenario.name + '-' + variant + '.png';
    await page.screenshot({ path: fileURLToPath(new URL(screenshot, output)) });
    return { variant, round, scenario, before, after, timing, segments, screenshot };
  });
}

function distribution(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  if (!n) return { n };
  return { n, medianMs: (sorted[(n - 1) >> 1] + sorted[n >> 1]) / 2,
    p95Ms: sorted[Math.ceil(n * 0.95) - 1], maxMs: sorted[n - 1] };
}
function summarize() {
  const variants = ['baseline', 'candidate'];
  return {
    compression: variants.map(variant => ({ variant, ...distribution(evidence.compression.filter(
      row => row.variant === variant).flatMap(row => row.samplesMs)) })),
    scenarios: scenarios.flatMap(scenario => variants.map(variant => {
      const rows = evidence.observations.filter(row => row.scenario.name === scenario.name && row.variant === variant);
      const allSaves = rows.flatMap(row => row.segments.saves);
      const scoreSaves = rows.flatMap(row => row.segments.saves.filter(
        save => save.rallies > row.before.match?.rallies));
      // Exclude the resume save from the segment comparisons for play.
      const saves = scenario.action === 'play' ? scoreSaves : allSaves;
      const visual = rows.flatMap(row => row.segments.visuals);
      const timing = rows.map(row => row.timing);
      const stat = key => distribution(saves.map(save => save[key]));
      return { scenario: scenario.name, variant, trials: rows.length,
        saveCalls: rows.map(row => row.segments.saves.length),
        saveTotal: stat('durationMs'), serialize: stat('serializeMs'), encode: stat('encodeMs'),
        compressionExclusive: stat('compressMs'), primaryWrite: stat('primaryMs'),
        recoveryWrite: distribution(saves.filter(save => save.recoveryCalls).map(save => save.recoveryMs)),
        unassigned: stat('unassignedMs'), action: distribution(timing.map(row => row.durationMs)),
        refreshLive: distribution(visual.filter(row => row.name === 'refreshLive').map(row => row.durationMs)),
        drawCourt: distribution(visual.filter(row => row.name === 'drawCourt').map(row => row.durationMs)),
        frameGap: distribution(timing.flatMap(row => row.frames.map(frame => frame.gapMs))),
        longTask: distribution(timing.flatMap(row => row.longTasks.map(task => task.durationMs))),
      };
    })),
  };
}
const writeRaw = () => writeFile(new URL('raw.json', output), JSON.stringify(evidence, null, 2));
try {
  for (let round = 1; round <= rounds; round++) {
    const order = round % 2 ? ['baseline', 'candidate'] : ['candidate', 'baseline'];
    for (const variant of order) {
      evidence.compression.push(await measureCompression(variant, round));
    }
    for (const scenario of scenarios) {
      const pair = {};
      for (const variant of order) {
        const row = await measureAction(variant, round, scenario);
        pair[variant] = row;
        evidence.observations.push(row);
        console.log(round, scenario.name, variant, row.segments.saves.length, 'saves',
          row.timing.durationMs.toFixed(1), 'ms action');
        await writeRaw();
      }
      assert.deepEqual(pair.baseline.before, pair.candidate.before, 'pre-action state');
      assert.deepEqual(pair.baseline.after, pair.candidate.after, 'state and persisted values');
      evidence.pairs.push({ round, scenario: scenario.name, equivalent: true });
    }
  }
  evidence.completedUtc = new Date().toISOString();
  evidence.complete = true;
} catch (error) {
  evidence.failure = error.message;
  throw error;
} finally {
  await writeRaw();
  await writeFile(new URL('summary.json', output), JSON.stringify(summarize(), null, 2));
  await browser.close();
  await server.close();
}
