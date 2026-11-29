import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { cpus, platform, release, totalmem } from 'node:os';
import { launchBrowser } from '../tests/browser-driver.mjs';
import { startPreview } from './preview.mjs';

const comparison = process.argv.includes('--long-career-comparison');
const out = new URL(comparison ? '../.artifacts/stage311-performance/long-career-comparison/'
  : '../.artifacts/stage311-performance/', import.meta.url);
const playMs = Number(process.env.PROFILE_PLAY_MS || 12000);
if (!Number.isFinite(playMs) || playMs <= 0) throw new Error('PROFILE_PLAY_MS must be positive');
await mkdir(out, { recursive: true });
const server = await startPreview();
const browser = await launchBrowser();
const result = { browser: browser.version(), utc: new Date().toISOString(), playMs, comparison, machine: {
  platform:platform(),release:release(),cpu:cpus()[0]?.model,logicalCPUs:cpus().length,totalMemoryBytes:totalmem()
}, scenarios: [] };
const fixture = async name => gunzipSync(await readFile(new URL('../tests/fixtures/stage311/' + name + '.packed.txt.gz', import.meta.url))).toString();
async function open(name) {
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: {width:1440,height:900} });
  const page = await context.newPage();
  await page.goto(server.url);
  if (name) {
    await page.evaluate(raw => localStorage.setItem(KEY, raw), await fixture(name));
    await page.reload();
    await page.getByRole('button', {name:/继续游戏/}).click();
  }
  return {page, context};
}
async function install(page) {
  await page.evaluate(() => {
    window.prof = { saves: [], longtasks: [], frames: [], action: '', priorFrame: null };
    const observer = new PerformanceObserver(list => {
      for (const e of list.getEntries()) prof.longtasks.push({start:e.startTime, duration:e.duration});
    });
    observer.observe({type:'longtask', buffered:false});
    function frame(now) {
      if (prof.priorFrame !== null) prof.frames.push({at:now, gap:now-prof.priorFrame});
      prof.priorFrame=now;prof.raf=requestAnimationFrame(frame);
    }
    prof.raf=requestAnimationFrame(frame);
    let active=null;
    const wrap = (name, fn) => function(...args) {
      const started=performance.now();
      try {return fn.apply(this,args)} finally {if(active){active[name]=(active[name]||0)+performance.now()-started;active[name+'Calls']=(active[name+'Calls']||0)+1}}
    };
    const stringify = JSON.stringify;
    JSON.stringify=function(...args){
      if(args[0]!==S)return stringify.apply(this,args);
      return wrap('json', stringify).apply(this,args);
    };
    utf8Encode250=wrap('utf8',utf8Encode250);
    const pack=pack250;
    pack250=function(...args){
      const utfBefore=active?.utf8||0;
      try{return wrap('packInclusive',pack).apply(this,args)}finally{
        if(active)active.packUtf8=(active.packUtf8||0)+(active.utf8||0)-utfBefore;
      }
    };
    worldRanks260=wrap('rankBuild',worldRanks260);
    recordRanks260=wrap('rankRecord',recordRanks260);
    const set=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){
      const label=key===KEY?'primaryWrite':key===BACKUP19?'recoveryWrite':'otherWrite';
      return wrap(label,set).call(this,key,value);
    };
    const base=save;
    save=function(...args){
      const parent=active, row={action:prof.action, at:performance.now(), week:S?.week, rallies:S?.match?.rallies,
        phase:S?.match?.phase, recoveryDue:S?.week!==backupWeek19, busy:busy()};
      active=row;
      try{return base.apply(this,args)}finally{
        row.total=performance.now()-row.at;row.failed=saveError;row.recoveryLimited=backupLimited276;
        row.primaryUnits=localStorage.getItem(KEY)?.length;prof.saves.push(row);active=parent;
      }
    };
  });
}
async function action(page, label, fn) {
  await page.evaluate(label=>{prof.action=label;prof.saves=[];prof.longtasks=[];prof.frames=[];prof.priorFrame=null},label);
  await page.waitForTimeout(100);
  const before=Date.now();
  const beforeRallies = await page.evaluate(() => S?.match?.rallies ?? null);
  const detail=await fn();
  await page.waitForTimeout(150);
  const observed=await page.evaluate(()=>({saves:prof.saves,longtasks:prof.longtasks,frames:prof.frames}));
  const row={label,wallMs:Date.now()-before,beforeRallies,detail,...observed};result.scenarios.push(row);
  await writeFile(new URL('results.json',out),JSON.stringify(result,null,2));
  console.log(label, 'saves', row.saves.length,'longtasks',row.longtasks.length,'wallMs',row.wallMs);
}
// Dispatch measured synchronous work as a browser task so Long Tasks can see it.
async function browserTask(page, fn, argument) {
  return page.evaluate(({source, argument}) => new Promise((resolve, reject) => {
    setTimeout(() => {
      try { resolve((0, eval)('(' + source + ')')(argument)); }
      catch (error) { reject(error); }
    }, 0);
  }), {source:fn.toString(), argument});
}
async function measureWeek(page, name) {
  await action(page, name + '-advance-week', () => browserTask(page, () => {
    const from = S.week;
    advanceWeek();
    return { from, to:S.week, queue:cp14().queue.length };
  }));
}
async function measurePlayback() {
  const teamState = comparison ? JSON.parse(gunzipSync(await readFile(new URL(
    '../tests/fixtures/stage311/v2.9-team-live.json.gz', import.meta.url))).toString()).match : null;
  for (const speed of [1,2,8]) {
    const { page, context } = await open(comparison ? 'long-career' : 'v2.9-team-live');
    try {
      if (teamState) await page.evaluate(match => {
        S.match = match;
        go('match');
      }, teamState);
      await install(page);
      await action(page, 'team-live-' + speed + 'x', async () => {
        await browserTask(page, value => { setSpeed(value); resumeMatch(); }, speed);
        await page.waitForTimeout(playMs);
        return page.evaluate(() => {
          stopRun();
          return { rallies:S.match.rallies, phase:S.match.phase };
        });
      });
      await page.screenshot({ path:fileURLToPath(new URL('match-' + speed + 'x.png', out)) });
      if (speed === 1) await action(page, 'team-skip', () => browserTask(page, () => {
        if (S.match.phase === 'break') resumeMatch();
        skipInterval();
        stopRun();
        return { rallies:S.match.rallies, phase:S.match.phase };
      }));
    } finally {
      await context.close();
    }
  }
}
try {
  for(const name of (comparison ? [] : ['founder','v2.5-compressed','cross-season-after','long-career'])) {
    const source=name==='founder'?undefined:name;
    const {page,context}=await open(source);
    if(name==='founder') {
      await page.getByRole('button',{name:'开始新游戏'}).click();
      await page.locator('#pname').fill('小档样本');
      await page.locator('#founderCountry240').selectOption('MAS');
      await page.getByRole('button',{name:'开始羽球生涯'}).click();
    }
    // Unmodified save is timed before any instrumentation is installed.
    const native=await browserTask(page,()=>{
      const times=[];for(let i=0;i<5;i++){let t=performance.now();save();times.push(performance.now()-t);if(saveError)throw Error('save failed')}
      return {times,rawUnits:JSON.stringify(S).length,packedUnits:localStorage.getItem(KEY).length,week:S.week};
    });
    result.scenarios.push({label:name+'-native-save',detail:native});
    await install(page);
    await action(page,name+'-instrumented-save',()=>browserTask(page,()=>{for(let i=0;i<5;i++)save()}));
    await action(page,name+'-rank-and-recovery-due',()=>browserTask(page,()=>{
      if(S.rankArchive260)S.rankArchive260.lastWeek=0;backupWeek19=-1;save();
    }));
    if(name==='cross-season-after') await measureWeek(page, name);
    await page.screenshot({path:fileURLToPath(new URL(name+'.png',out))});
    await context.close();
  }
  await measurePlayback();
  if (comparison) {
    const { page, context } = await open('long-career');
    try {
      await install(page);
      await measureWeek(page, 'long-career');
      await page.screenshot({ path:fileURLToPath(new URL('week.png', out)) });
    } finally {
      await context.close();
    }
  } else {
    const {page,context}=await open();
    await page.getByRole('button',{name:'开始新游戏'}).click();
    await page.locator('#pname').fill('性能样本');await page.locator('#founderCountry240').selectOption('MAS');
    await page.getByRole('button',{name:'开始羽球生涯'}).click();
    await page.evaluate(()=>{S.champion=true;S.trophies=1;const d=draft240();d.short='PERF';d.region='KL'});
    await install(page);
    await action(page,'found-club-constructed-champion-precondition',()=>browserTask(page,()=>{
      const founded=found240();return {founded,teams:cp14().teams.length,week:S.week};
    }));
    await page.screenshot({path:fileURLToPath(new URL('found-club.png',out))});
    await context.close();
  }
} finally {
  await writeFile(new URL('results.json',out),JSON.stringify(result,null,2));
  await browser.close();await server.close();
}
