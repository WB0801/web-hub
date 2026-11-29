import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { launchBrowser } from './browser-driver.mjs';
import { startPreview } from '../tools/preview.mjs';

let browser, preview, page;
const seeds = [0, 1, 7, 12345, 0xffffffff];
const categories = ['MS', 'WS', 'MD', 'WD', 'XD'];
const golden = JSON.parse(await readFile(new URL('./stage311-match-golden.json', import.meta.url), 'utf8'));
before(async () => {
  preview = await startPreview();
  browser = await launchBrowser();
  page = await browser.newPage({ serviceWorkers: 'block' });
  await page.goto(preview.url);
  await page.evaluate(() => {
    window.matchFixture311 = (category, seed) => {
      const make = (id, gender, style, hand, n) =>
        makePlayer(id, gender, 20, hand, style, 60, rng(n), id);
      const a = make('p1', category === 'WS' || category === 'WD' ? '女' : '男', 'attack', '左手', 1);
      const b = make('b', a.gender, 'defense', '右手', 2);
      const c = make('c', category === 'XD' ? '女' : a.gender, 'balanced', '右手', 3);
      const d = make('d', c.gender, 'control', '左手', 4);
      const doubles = ['MD', 'WD', 'XD'].includes(category);
      return makeUnitMatch(unit(category, doubles ? [a,c] : [a], 50, 'my'),
        unit(category, doubles ? [b,d] : [b], 50, 'ai'), seed);
    };
    window.completeFixture311 = (category, seed) => {
      const m = matchFixture311(category, seed);
      m.phase = 'live';
      beginSegment(m);
      for (let guard = 0; m.phase !== 'done' && guard < 140; guard++) {
        if (m.phase === 'break') { m.phase = 'live'; beginSegment(m); }
        awardRally(m, makeRally(m));
      }
      return m;
    };
  });
});
after(async () => { await browser?.close(); await preview?.close(); });

for (const category of categories) for (const seed of seeds) {
  test('V3.1.1 ' + category + ' seed=' + seed + ' 完整状态重放', async () => {
    const play = () => page.evaluate(([category, seed]) => completeFixture311(category, seed), [category, seed]);
    const first = await play();
    assert.deepEqual(first, await play());
    const projection = {
      games:first.games, sets:first.sets, winner:first.winner, rallies:first.rallies,
      totalShots:first.totalShots, seed:first.seed, stats:first.stats, memberStats:first.memberStats ?? null,
      fitness:first.fitness, memberFitness:first.memberFitness ?? null
    };
    const digest = createHash('sha256').update(JSON.stringify(projection)).digest('hex');
    assert.equal(digest, golden.find(row => row.category === category && row.seed === seed).sha256);
    assert.equal(first.finished, true);
    assert.equal(first.phase, 'done');
    assert.equal(first.sets[first.winner], 2);
    assert.equal(first.category, category);
    assert.equal(first.rallies, first.games.flat().reduce((sum, n) => sum + n, 0));
    assert.equal(first.stats.reduce((sum, s) => sum + s.points, 0), first.rallies);
    assert.ok(first.totalShots >= first.rallies);
    assert.ok(Number.isInteger(first.seed) && first.seed >= 0 && first.seed <= 0xffffffff);
    assert.ok(first.games.length >= 2 && first.games.length <= 3);
    for (const game of first.games) {
      const hi = Math.max(...game), lo = Math.min(...game);
      assert.ok(hi <= 21 && hi >= 15);
      assert.ok(hi === 21 || hi - lo >= 2);
    }
    if (category.length === 2 && ['MD','WD','XD'].includes(category)) {
      assert.equal(first.members.length, 4);
      assert.equal(first.memberStats.length, 4);
      assert.ok(first.memberFitness.every(Number.isFinite));
    }
  });
}

test('V3.1.1 五项目双方的 14平、20平、局末与决胜局8分换边', async () => {
  const results = await page.evaluate(() => {
    const rows = [];
    for (const cat of ['MS','WS','MD','WD','XD']) for (const winner of [0,1]) {
      const m = matchFixture311(cat, 7);
      m.phase = 'live';
      m.score = [14,14];
      beginSegment(m);
      awardRally(m, {winner, length:1, reason:'边界输入'});
      const deuce = {score:[...m.score], phase:m.phase, games:m.games.length};
      awardRally(m, {winner, length:1, reason:'边界输入'});
      const winByTwo = {games:copy(m.games), phase:m.phase, sets:[...m.sets], set:m.set};
      const cap = matchFixture311(cat, 7);
      cap.phase = 'live'; cap.score = [20,20]; cap.sets = winner ? [0,1] : [1,0];
      beginSegment(cap);
      awardRally(cap, {winner, length:1, reason:'边界输入'});
      const third = matchFixture311(cat, 7);
      third.phase = 'live'; third.set = 3; third.sets = [1,1];
      third.score = winner ? [6,7] : [7,6];
      beginSegment(third);
      awardRally(third, {winner, length:1, reason:'边界输入'});
      const halfway = {half:third.half, flip:third.flip, phase:third.phase, score:[...third.score]};
      third.phase = 'live'; beginSegment(third);
      awardRally(third, {winner:1-winner, length:1, reason:'边界输入'});
      rows.push({cat,winner,deuce,winByTwo,cap:{games:cap.games,phase:cap.phase,winner:cap.winner},
        halfway, after:{half:third.half,flip:third.flip,phase:third.phase}});
    }
    return rows;
  });
  assert.equal(results.length, 10);
  for (const r of results) {
    assert.equal(r.deuce.phase, 'live');
    assert.equal(r.deuce.games, 0);
    assert.equal(r.deuce.score[r.winner], 15);
    assert.equal(r.winByTwo.games[0][r.winner], 16);
    assert.equal(r.winByTwo.games[0][1-r.winner], 14);
    assert.equal(r.winByTwo.phase, 'break');
    assert.equal(r.winByTwo.set, 2);
    assert.equal(r.cap.games[0][r.winner], 21);
    assert.equal(r.cap.games[0][1-r.winner], 20);
    assert.equal(r.cap.phase, 'done');
    assert.equal(r.cap.winner, r.winner);
    assert.deepEqual(r.halfway, {half:true,flip:true,phase:'break',score:r.winner ? [6,8] : [8,6]});
    assert.deepEqual(r.after, {half:true,flip:true,phase:'live'});
  }
});

test('V3.1.1 种子0沿用现有种子1初始化语义', async () => {
  const state = await page.evaluate(() => ['MS','WS','MD','WD','XD'].map(cat => {
    const a = matchFixture311(cat,0), b = matchFixture311(cat,1);
    return {cat, a:a.seed, b:b.seed, serverA:a.server, serverB:b.server};
  }));
  for (const row of state) {
    assert.equal(row.a, 1);
    assert.equal(row.b, 1);
    // Initial server is computed from the supplied seed before seed-zero normalization.
    assert.equal(row.serverA, 0);
    assert.equal(row.serverB, 1);
  }
});

test('V3.1.1 五项目未提交回合、正常提交及快进保持同一末态', async () => {
  await page.getByRole('button', {name:'开始新游戏'}).click();
  await page.locator('#pname').fill('提交边界 QA');
  await page.locator('#founderCountry240').selectOption('MAS');
  await page.getByRole('button', {name:'开始羽球生涯'}).click();
  for (const category of categories) {
    const result = await page.evaluate(cat => {
      stopRun();
      S.match = matchFixture311(cat,12345);
      S.match.phase = 'live'; beginSegment(S.match);
      go('match');
      const before = copy(S.match);
      prepareRally();
      const unchanged = JSON.stringify(before) === JSON.stringify(S.match);
      const expected = copy(before);
      awardRally(expected, makeRally(expected));
      commitRally();
      const committed = copy(S.match);
      prepareRally();
      const untilBreak = copy(S.match);
      while (untilBreak.phase === 'live') awardRally(untilBreak, makeRally(untilBreak));
      skipInterval();
      const skipped = copy(S.match);
      const persisted = readSave19(KEY).match;
      return {unchanged, expected, committed, untilBreak, skipped, persisted, pending:run.rally};
    }, category);
    assert.equal(result.unchanged, true, category);
    assert.deepEqual(result.committed, result.expected, category + ' commit');
    assert.deepEqual(result.skipped, result.untilBreak, category + ' skip');
    assert.deepEqual(result.persisted, result.skipped, category + ' storage');
    assert.equal(result.pending, null);
  }
});
