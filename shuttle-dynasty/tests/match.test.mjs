import { test } from 'node:test';
import assert from 'node:assert/strict';
import { launchBrowser } from './browser-driver.mjs';
import { startPreview } from '../tools/preview.mjs';

test('比赛种子 12345 · 单打与混双的比分、拍数、末态和重放一致', async t => {
  const server = await startPreview();
  t.after(server.close);
  const browser = await launchBrowser();
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(server.url);
  const play = () => page.evaluate(() => {
    const g = SDTest;
    const athlete = (id, gender, style, seed) =>
      g.makePlayer(id, gender, 20, '右手', style, 60, g.rng(seed), id);
    const a = athlete('a', '男', 'attack', 1), b = athlete('b', '男', 'defense', 2);
    const c = athlete('c', '女', 'balanced', 3), d = athlete('d', '女', 'control', 4);
    const singles = g.autoMatch(a, b, 12345);
    const mixed = g.simulateUnit(g.unit('XD', [a,c], 50, 'my'), g.unit('XD', [b,d], 50, 'ai'), 12345);
    return [singles, mixed].map(m => ({
      games: m.games, rallies: m.rallies, shots: m.totalShots, seed: m.seed,
      stats: m.stats, memberStats: m.memberStats, fitness: m.fitness
    }));
  });
  const first = await play();
  assert.deepEqual(first, await play());
  assert.deepEqual(first.map(m => [m.games, m.rallies, m.shots, m.seed]), [
    [[[15,9],[12,15],[15,11]], 77, 677, 3650837696],
    [[[10,15],[12,15]], 52, 433, 1294438753]
  ]);
});
