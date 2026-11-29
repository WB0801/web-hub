import { execFileSync } from 'node:child_process';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { gzipSync, gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { launchBrowser } from './browser-driver.mjs';
import { startPreview } from '../tools/preview.mjs';

const folder = new URL('./fixtures/stage311/', import.meta.url);
await mkdir(folder, { recursive: true });
const old = gunzipSync(await readFile(new URL('./fixtures/v1.9-club.json.gz', import.meta.url))).toString();
const server = await startPreview();
const browser = await launchBrowser();
const metadata = { browser: browser.version(), fixedTime: '2024-01-08T12:00:00Z', fixtures: [] };
async function pageAt(revision) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const p = await context.newPage();
  if (revision) {
    const html = execFileSync('git', ['show', revision + ':shuttle-dynasty/index.html'], { maxBuffer: 4e6 }).toString();
    await context.route('**/shuttle-dynasty/', r => r.fulfill({ contentType: 'text/html', body: html }));
  }
  await p.clock.setFixedTime(new Date(metadata.fixedTime));
  await p.goto(server.url);
  await p.evaluate(raw => localStorage.setItem(KEY, raw), old);
  await p.reload();
  await p.getByRole('button',{name:/继续游戏/}).click();
  return p;
}
async function capture(p, name, revision, construction) {
  const result = await p.evaluate(() => {
    save();
    if (saveError) throw Error('Fixture storage failed');
    return { raw: JSON.stringify(S), packed: localStorage.getItem(KEY),
      week: S.week, version: S.version, teams: cp14().teams.length };
  });
  for (const [ext, content] of [['json',result.raw],['packed.txt',result.packed]]) {
    const data = gzipSync(content, { level: 9 });
    await writeFile(new URL(name + '.' + ext + '.gz', folder), data);
    metadata.fixtures.push({ file: name + '.' + ext + '.gz', revision, construction,
      week: result.week, version: result.version, teams: result.teams,
      units: content.length, bytes: Buffer.byteLength(content), sha256: createHash('sha256').update(data).digest('hex') });
  }
  console.log(name, result.week, result.version, result.raw.length, result.packed.length);
}
try {
  const v25 = 'f69a7b20fa24cf878b43b918244124d84590c6fe';
  let p = await pageAt(v25);
  await capture(p, 'v2.5-compressed', v25, '真实 V2.5.0 迁移原 V1.9 W10 档并调用 save，保留真实 SDZ250 值');
  await p.context().close();
  const v29 = 'ce1786196fb7a115761033b98e6ee2ee0a0d535c';
  p = await pageAt(v29);
  console.log(await p.evaluate(() => ({ cats: CATS.map(k=>[k,myUnits(k).length]), es: teamEvents293().slice(0,2) })));
  const setup = await p.evaluate(() => {
    for(let i=0;i<6;i++) {
      const p=genAthlete('stage311-'+i,i<3?'男':'女',60,rng(700+i));
      p.country219='MAS';p.contract=200;S.club.roster.push(p);
    }
    const ids=S.club.roster.slice(-6).map(p=>p.id);
    for(const [k,picks] of Object.entries({MS:[0],WS:[3],MD:[0,1],WD:[3,4],XD:[2,5]}))
      S.club.slots[k]=[{ids:picks.map(i=>ids[i]),chem:70}];
    const e=teamEvents293()[0]; S.week=e.week;
    for (const k of CATS) {
      const u=myUnits(k)[0]; if(u) {
        const error=teamUpdate293(e,k,u.id); if(error)throw Error(error);
      }
    }
    const error=teamConfirm293(e,true);if(error)throw Error(error);
    const plan=weeklyPlan276();
    const j=executeCup276(plan.cup);if(!j)throw Error('No own team job');
    cp14().queue.push(j);prime14();launch14();resumeMatch();skipInterval();
    return {event:e.id, line:Object.keys(j.line), phase:S.match?.phase, queue:cp14().queue.length};
  });
  console.log(setup);
  await capture(p, 'v2.9-team-live', v29, '由 V2.9.5 迁移 W10 俱乐部，设置到下一团体赛周，真实选择五项/确认报名/计划/排队/启动/局间；跳周为边界构造');
  await p.context().close();
  p=await pageAt();
  await p.evaluate(() => { S.week=52; life17().lastWeek=51; save(); });
  await capture(p,'cross-season-before','81d264ad874463b803238262848c61ac9456b9f1','V3.0.0 迁移后设置到 W52，供年度边界回归；非从 W10 连续游玩');
  await p.evaluate(()=>finish14());
  await capture(p,'cross-season-after','81d264ad874463b803238262848c61ac9456b9f1','从 cross-season-before 真实 finish14 进入 W53');
  // Exercise real weekly world development and annual logic. The league is unentered.
  for(let i=0;i<104;i++) {
    await p.evaluate(()=>{settle16();finish14()});
    if(i%20===0) console.log('long career progress',i);
  }
  await capture(p,'long-career','81d264ad874463b803238262848c61ac9456b9f1','从 W53 连续 104 次真实 settle16/finish14 到 W157，未报名赛事；含发展、年度老化/补员和账本');
} finally {
  await writeFile(new URL('manifest.json',folder),JSON.stringify(metadata,null,2));
  await browser.close();await server.close();
}
