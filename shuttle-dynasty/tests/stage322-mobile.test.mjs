import {after,before,test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {gunzipSync} from 'node:zlib';
import {launchBrowser} from './browser-driver.mjs';
import {startPreview} from '../tools/preview.mjs';

const root=new URL('../',import.meta.url),out=new URL('.artifacts/stage322/',root);
const baselineOnly=process.env.SD322_BASELINE_ONLY==='1';
const baseline=execFileSync('git',['show','9e5682a:shuttle-dynasty/index.html'],
  {cwd:fileURLToPath(root),maxBuffer:4e6});
const save=gunzipSync(await readFile(new URL('./fixtures/stage311/cross-season-after.packed.txt.gz',import.meta.url))).toString();
let browser,server;
before(async()=>{
  await mkdir(out,{recursive:true});
  server=await startPreview();
  browser=await launchBrowser();
});
after(async()=>{await browser?.close();await server?.close()});

async function open(t,{width=390,height=844,touch=true,old=false}={}){
  const context=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,
    deviceScaleFactor:1,serviceWorkers:'block'});
  t.after(()=>context.close());
  if(old)await context.route(server.url,route=>route.fulfill({contentType:'text/html; charset=utf-8',body:baseline}));
  const p=await context.newPage();
  p.setDefaultTimeout(6500);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto(server.url);
  await p.evaluate(raw=>localStorage.setItem(KEY,raw),save);
  await p.reload();
  await p.getByRole('button',{name:/继续游戏/}).click();
  return {p,errors,touch};
}

const goButton=(key)=>"button[onclick=\"go('"+key+"')\"]";
const press=(ctx,el)=>ctx.touch?el.tap():el.click();
async function move(ctx,key) {
  const {p}=ctx;
  let button=p.locator('aside '+goButton(key)+':visible').first();
  if(!await button.isVisible()){
    await press(ctx,p.locator('#navToggle204'));
    button=p.locator('#navMore204 '+goButton(key));
  }
  await press(ctx,button);
  assert.equal(await p.evaluate(()=>view),key);
}
async function shot(p,name){
  await p.screenshot({path:fileURLToPath(new URL(name+'.png',out)),animations:'disabled'});
}

async function layout(p){
  return p.evaluate(()=>{
    const rect=(query)=>{
      const el=document.querySelector(query);
      if(!el||!el.getClientRects().length)return null;
      const {x,y,width,height}=el.getBoundingClientRect();
      return {x,y,width,height};
    };
    return { view,viewport:[innerWidth,innerHeight],docScroll:document.documentElement.scrollWidth,
      header:rect('body > header'),bottom:rect('aside'),main:rect('#main'),
      nextEvent:rect('.nextEvent262'),totalDOM:document.querySelectorAll('*').length,
      scrollTop:window.scrollY,scrollHeight:document.documentElement.scrollHeight,
      candidate:!!document.querySelector('[data-mobile322]') };
  });
}

async function renderSamples(p){
  return p.evaluate(async()=>{
    const pages=['home','player','roster','training','events','world','market','business'];
    const rows=[],longTasks=[];
    const observer=new PerformanceObserver(list=>longTasks.push(...list.getEntries().map(e=>e.duration)));
    observer.observe({type:'longtask'});
    for(let iteration=0;iteration<6;iteration++)for(const page of pages){
      await new Promise(resolve=>setTimeout(resolve,0));
      const start=performance.now();
      go(page);
      document.querySelector('#main').getBoundingClientRect();
      if(iteration)rows.push({page,iteration,ms:performance.now()-start});
    }
    await new Promise(resolve=>setTimeout(resolve,50));
    observer.disconnect();
    return {rows,longTasks};
  });
}

test('桌面 Chrome 移动视口管理路径与改动前后证据', {timeout:120000},async t=>{
  for(const old of baselineOnly?[true]:[true,false]){
    const ctx=await open(t,{old}), {p}=ctx, tag=old?'before':'after', pages={};
    const capture=async key=>{pages[key]=await layout(p);await shot(p,tag+'-'+key)};
    for(const key of ['home','player','roster','training','events','world','market','business']){
      if(await p.evaluate(()=>view)!==key)await move(ctx,key);
      if(key==='events'){
        await capture('events');
        await p.evaluate(()=>tab14('entry'));
        await capture('entry');
        await press(ctx,p.locator('.entryRow294 button:visible').first());
        await p.locator('#ui271Overlay').waitFor();
        await capture('entry-detail');
        await p.keyboard.press('Escape');
      }else if(key==='world'){
        await capture('world');
        await p.evaluate(()=>{const b=[...document.querySelectorAll('#main button')].find(b=>b.textContent.includes('排名'));b?.click()});
        await capture('ranking');
      }else await capture(key);
    }
    await press(ctx,p.locator('#navToggle204'));
    await capture('more');
    await p.keyboard.press('Escape');
    const timing=await renderSamples(p);
    await p.evaluate(()=>{
      const c=cp14(),ps=S.club.roster.filter(p=>p.gender==='女').slice(0,2);
      const a=c.teams.slice(0,7).map(t=>aiUnit14(t,'WD'));
      if(ps.length===1){
        const teammate={...ps[0],id:'review322-player-two',name:'Charlotte Alexandra 李晓明'};
        S.club.roster.push(teammate);ps.push(teammate);
      }
      const own=unit('WD',ps,50,'my');
      S.match=null;stopRun();S.seed=51322;
      const e={id:'review322',name:'翠湖手机公开赛',week:S.week,wn:weekNo(),draw:8,code:'local',tier:0,prize:4200};
      const j=makePersonal14(e,'WD',own,a);
      const next=makePersonal14({...e,id:'review-next322',name:'青竹公开赛'},'WD',own,a);
      c.queue=[j,next];
      prime14();
      view='events';save();render();
    });
    const ready=await p.locator('.nextEvent262').textContent();
    await press(ctx,p.getByRole('button',{name:'模拟整个项目',exact:true}));
    await p.locator('[data-result321]').waitFor({timeout:20000});
    await capture('results');
    assert.deepEqual(ctx.errors,[]);
    await writeFile(new URL(tag+'-audit.json',out),JSON.stringify({browser:browser.version(),pages},null,2)+'\n');
    await writeFile(new URL(tag+'-performance.json',out),JSON.stringify({browser:browser.version(),...timing},null,2)+'\n');
    if(!old){
      assert.ok(pages.home.candidate);
      assert.ok(pages.home.header.height<100&&pages.home.bottom.height>=44);
      assert.match(await p.locator('#event321').innerText(),/我方成绩/);
      assert.match(ready,/下一项目待开始/);
      assert.match(await p.locator('.nextEvent262').innerText(),/项目已结束待确认/);
      await press(ctx,p.getByRole('button',{name:'确认结果 · 下一项目',exact:true}));
      assert.match(await p.locator('.nextEvent262').innerText(),/下一项目待开始/);
    }
  }
});

for(const width of [320,375,390,430]){
  test('竖屏 '+width+'px · 可点区域、长姓名、训练、弹层及滚动', {skip:baselineOnly},async t=>{
    const ctx=await open(t,{width,height:844}),{p}=ctx;
    assert.equal((await layout(p)).docScroll,width);
    assert.ok(await p.locator('[data-mobile322] .m322Action').isVisible());
    await move(ctx,'player');
    assert.equal(await p.locator('.m322ProfileVitals dt').count(),4);
    assert.ok((await p.locator('.playerhead > .grow').boundingBox()).width>width/2);
    await move(ctx,'roster');
    await p.evaluate(()=>{S.club.roster[0].name='Charlotte Alexandra 多语言宽度挑战用球员姓名';render()});
    assert.equal((await layout(p)).docScroll,width);
    const filters=p.locator('.m322RosterFilters');
    assert.equal(await filters.evaluate(el=>el.open),false);
    await press(ctx,filters.locator('summary'));
    await filters.getByRole('searchbox').fill('Charlotte');
    assert.equal(await p.locator('.m3RosterRow:visible').count(),1);
    await press(ctx,filters.locator('summary'));
    const player=p.locator('.m3RosterRow:visible').first();
    assert.ok((await player.boundingBox()).height>=44);
    await press(ctx,player);
    const sheet=p.locator('#ui271Overlay');
    await sheet.waitFor();
    assert.ok((await sheet.getByRole('button',{name:'关闭',exact:true}).boundingBox()).height>=44);
    await p.keyboard.press('Escape');
    await sheet.waitFor({state:'hidden'});
    assert.equal(await player.evaluate(el=>document.activeElement===el),true);
    await move(ctx,'training');
    const apply=p.getByRole('button',{name:'按建议安排全队',exact:true});
    assert.ok((await apply.boundingBox()).height>=44);
    const before=await p.evaluate(()=>{
      const set=Storage.prototype.setItem;
      window.stage322Training={writes:[],start:0,total:0};
      Storage.prototype.setItem=function(key,value){
        const start=performance.now();
        try{return set.call(this,key,value)}finally{
          if(key===KEY)stage322Training.writes.push(performance.now()-start);
        }
      };
      const button=document.querySelector('.m322TrainApply');
      button.addEventListener('click',()=>{stage322Training.start=performance.now()},{capture:true,once:true});
      button.addEventListener('click',()=>{stage322Training.total=performance.now()-stage322Training.start},{once:true});
      return S.seed;
    });
    await press(ctx,apply);
    await p.getByRole('status').filter({hasText:'训练计划已保存'}).waitFor();
    assert.equal(await p.evaluate(()=>S.seed),before);
    const timing=await p.evaluate(()=>stage322Training);
    assert.equal(timing.writes.length,1);
    await writeFile(new URL('training-'+width+'-performance.json',out),JSON.stringify(timing,null,2)+'\n');
    await press(ctx,p.locator('#navToggle204'));
    assert.equal(await p.locator('#navToggle204').getAttribute('aria-expanded'),'true');
    await p.keyboard.press('Escape');
    assert.equal(await p.locator('#navToggle204').getAttribute('aria-expanded'),'false');
    assert.equal(await p.locator('#navToggle204').evaluate(el=>el===document.activeElement),true);
    assert.deepEqual(ctx.errors,[]);
  });
}

test('横竖屏切换、模拟安全区及单页滚动', {skip:baselineOnly},async t=>{
  const ctx=await open(t),{p}=ctx;
  await p.evaluate(()=>{
    const style=document.documentElement.style;
    style.setProperty('--m1-safe-top','24px');
    style.setProperty('--m1-safe-bottom','28px');
    style.setProperty('--m1-safe-left','12px');
    style.setProperty('--m1-safe-right','12px');
  });
  const portrait=await layout(p);
  assert.ok(portrait.bottom.x>=12&&844-portrait.bottom.y-portrait.bottom.height>=28);
  await press(ctx,p.locator('#navToggle204'));
  await p.locator('#navMore204').waitFor();
  await press(ctx,p.locator('header .brand'));
  assert.equal(await p.locator('#navToggle204').getAttribute('aria-expanded'),'false');
  await move(ctx,'roster');
  await press(ctx,p.locator('.m3RosterRow:visible').first());
  const sheet=p.locator('#ui271Overlay');
  await sheet.waitFor();
  await shot(p,'after-safe-area-sheet');
  const box=await sheet.boundingBox();
  assert.ok(box.x>=12&&844-box.y-box.height>=28,JSON.stringify(box));
  await p.keyboard.press('Escape');
  await move(ctx,'training');
  await press(ctx,p.locator('#navToggle204'));
  await p.setViewportSize({width:844,height:390});
  await p.waitForFunction(()=>document.querySelector('#navToggle204').getAttribute('aria-expanded')==='false');
  assert.equal((await layout(p)).docScroll,844);
  await shot(p,'after-training-landscape');
  await p.setViewportSize({width:390,height:844});
  await p.getByRole('button',{name:'按建议安排全队'}).waitFor();
  assert.equal((await layout(p)).docScroll,390);
  const scroll=await p.locator('#main').evaluate(el=>getComputedStyle(el).overflowY);
  assert.ok(!['auto','scroll'].includes(scroll));
  assert.deepEqual(ctx.errors,[]);
});

test('768px 平板与 1440px 桌面保留正常导航和训练入口', {skip:baselineOnly},async t=>{
  for(const [width,height,touch] of [[768,1024,true],[1440,900,false]]){
    const ctx=await open(t,{width,height,touch}),{p}=ctx;
    await move(ctx,'training');
    await p.getByRole('button',{name:'按建议安排全队'}).waitFor();
    assert.equal((await layout(p)).docScroll,width);
    await shot(p,'after-training-'+width);
    assert.deepEqual(ctx.errors,[]);
  }
});
