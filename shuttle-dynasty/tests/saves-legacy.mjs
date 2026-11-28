// Rebuild two QA saves using the published V1.9 program and its gameplay entry points.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { launchBrowser } from './browser-driver.mjs';

const release = '752392878b23adddf8829933dc3c0d29c75ac6e3';
const root = fileURLToPath(new URL('../', import.meta.url));
const fixtureDir = new URL('./fixtures/', import.meta.url);
const html = execFileSync('git', ['show', release + ':shuttle-dynasty/index.html'], {
  cwd: root, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024,
});
const browser = await launchBrowser();
try {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  // A reserved domain is fulfilled locally. No connection to the live game is made.
  await context.route('**/*', route => route.request().isNavigationRequest()
    ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
    : route.abort());
  await page.clock.setFixedTime(new Date('2024-01-08T12:00:00Z'));
  await page.goto('http://legacy.invalid/shuttle-dynasty/');
  const samples = await page.evaluate(() => {
    const rawSave = () => localStorage.getItem('shuttle-dynasty-v1');
    SDTest.createGame({ name: '林羽 QA', gender: '女', age: 19, hand: '左手', style: 'attack' }, 20240518);
    toggleEntry();
    for (let i = 0; i < 4; i++) SDTest.advanceWeek();
    SDTest.startOwnMatch();
    SDTest.resumeMatch();
    SDTest.skipInterval();
    const match = rawSave();
    // Play out the season. All rally, result, prize and club logic comes from V1.9.
    for (let action = 0; action < 600 && !S.club; action++) {
      if (S.match?.phase === 'done') SDTest.recordMatch();
      else if (S.match) {
        if (S.match.phase !== 'live') SDTest.resumeMatch();
        SDTest.skipInterval();
      } else if (S.tournament?.finished) endTournament();
      else if (S.tournament) SDTest.startOwnMatch();
      else {
        if (!S.entered) toggleEntry();
        SDTest.advanceWeek();
      }
    }
    if (!S.club) throw Error('V1.9 founder did not reach club stage');
    SDTest.staff16('technical', 1);
    SDTest.advanceWeek();
    save();
    return { match, club: rawSave() };
  });
  assert.equal(JSON.parse(samples.match).match.phase, 'break');
  const club = JSON.parse(samples.club);
  assert.ok(club.trophies && club.club.business16.settled.length);
  assert.ok(club.club.business16.records.some(row => row.category === 'investment'));
  await mkdir(fixtureDir, { recursive: true });
  for (const [name, raw] of Object.entries(samples)) {
    assert.equal(JSON.parse(raw).version, '1.9');
    const file = new URL('v1.9-' + name + '.json.gz', fixtureDir);
    await writeFile(file, gzipSync(raw, { level: 9 }));
    console.log('Generated', fileURLToPath(file), 'week', JSON.parse(raw).week);
  }
} finally {
  await browser.close();
}
