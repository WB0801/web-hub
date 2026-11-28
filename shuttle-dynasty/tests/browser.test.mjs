import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from './browser-driver.mjs';
import { startPreview } from '../tools/preview.mjs';

let browser, server;
const out = fileURLToPath(new URL('../.artifacts/browser/', import.meta.url));
before(async () => {
  await mkdir(out, { recursive: true });
  server = await startPreview();
  browser = await launchBrowser();
});
after(async () => { await browser?.close(); await server?.close(); });

for (const [name, width, height, touch] of [
  ['desktop', 1440, 900, false], ['portrait', 390, 844, true], ['landscape', 844, 390, true]
]) {
  test(name + ' · 新建、训练、报名、观赛、刷新续玩', { timeout: 90000 }, async t => {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch,
      isMobile: touch, deviceScaleFactor: 1, serviceWorkers: 'block' });
    t.after(() => context.close());
    const p = await context.newPage();
    p.setDefaultTimeout(6500);
    const errors = [], pages = [];
    p.on('pageerror', e => errors.push(e.message));
    const use = async (locator) => touch ? locator.tap() : locator.click();
    const button = name => p.getByRole('button', { name, exact: typeof name === 'string' }).filter({ visible: true }).first();
    const tap = name => use(button(name));
    async function snapshot(stage) {
      const layout = await p.evaluate(() => ({
        width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth,
        viewport: [innerWidth, innerHeight], coarse: matchMedia('(pointer:coarse)').matches,
        elements: document.getElementsByTagName('*').length
      }));
      pages.push({ stage, ...layout });
      await p.screenshot({ path: out + name + '-' + stage + '.png' });
      assert.equal(layout.coarse, touch);
      assert.equal(layout.width, width);
      assert.ok(layout.scrollWidth <= width + 1, stage + ' page overflow ' + layout.scrollWidth);
    }
    await p.goto(server.url);
    await snapshot('menu');
    await tap('开始新游戏');
    await p.locator('#pname').fill('基线球员');
    await p.locator('#founderCountry240').selectOption('MAS');
    await tap('开始羽球生涯');
    assert.equal(await p.evaluate(() => S.week), 1);
    await snapshot('home');
    await tap('训练');
    assert.equal(await p.evaluate(() => view), 'training');
    await snapshot('training');
    await tap('赛事');
    await tap('报名赛事');
    assert.equal(await p.evaluate(() => !!S.entered), true);
    for (let i = 0; i < 3; i++) await tap(/推进本周/);
    assert.equal(await p.evaluate(() => S.week), 3);
    await tap(/进入下一场/);
    await tap('开始比赛');
    await p.locator('#court').waitFor({ state: 'visible' });
    const intervals = await p.evaluate(() => new Promise(resolve => {
      const samples = [];
      let last;
      function frame(now) {
        if (last !== undefined) samples.push(now - last);
        last = now;
        if (samples.length < 60) requestAnimationFrame(frame);
        else resolve(samples.sort((a, b) => a - b));
      }
      requestAnimationFrame(frame);
    }));
    await snapshot('match');
    const court = await p.locator('#court').boundingBox();
    assert.ok(court.width > 100 && court.height > 75);
    if (name === 'portrait') {
      await tap(/暂停/);
      const before = await p.evaluate(() => [S.match.seed, S.match.score, S.match.games]);
      await p.setViewportSize({ width: height, height: width });
      await p.waitForFunction(() => matchMedia('(orientation:landscape)').matches);
      assert.equal(await p.locator('#court:visible').count(), 1);
      await p.setViewportSize({ width, height });
      await p.waitForFunction(() => matchMedia('(orientation:portrait)').matches);
      assert.deepEqual(await p.evaluate(() => [S.match.seed, S.match.score, S.match.games]), before);
    }
    await tap(/快进/);
    assert.ok(await p.evaluate(() => ['break', 'done'].includes(S.match?.phase) && S.match.rallies > 0));
    await p.reload();
    await tap(/继续游戏/);
    assert.deepEqual(await p.evaluate(() => [S.player.name, S.week, !!S.match]), ['基线球员', 3, true]);
    assert.deepEqual(errors, []);
    const result = { browser: browser.version(), name, pages, court, pageErrors: errors,
      frameMs: { samples: intervals.length, median: intervals[30], p95: intervals[56], max: intervals.at(-1) } };
    await writeFile(out + name + '.json', JSON.stringify(result, null, 2));
    t.diagnostic(JSON.stringify({ name, court, frameMs: result.frameMs }));
  });
}
