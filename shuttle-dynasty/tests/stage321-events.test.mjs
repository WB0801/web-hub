import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { launchBrowser } from './browser-driver.mjs';
import { startPreview } from '../tools/preview.mjs';
import { eventResult321, resultCard321 } from '../src/event-results.js';

const reports = new URL('../.artifacts/stage321/events/', import.meta.url);
const raw = gunzipSync(await readFile(new URL('./fixtures/stage311/v2.9-team-live.packed.txt.gz', import.meta.url))).toString();
let browser, preview;
before(async () => {
  await mkdir(reports,{recursive:true});
  preview=await startPreview();
  browser=await launchBrowser();
});
after(async () => { await browser?.close(); await preview?.close(); });

async function open(t,{width=390,height=844,touch=true}={}) {
  const context=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,
    serviceWorkers:'block',deviceScaleFactor:1});
  t.after(()=>context.close());
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(preview.url);
  await page.evaluate(data=>localStorage.setItem(KEY,data),raw);
  await page.reload();
  await page.getByRole('button',{name:/继续游戏/}).click();
  return {page,context,errors};
}

async function fixture(page, {category='WS', seed=31001, level=98, other=39, size=32, count=size}={}) {
  await page.evaluate(({category,seed,level,other,size,count})=>{
    stopRun(); S.match=null;
    const c=cp14(), sex=category==='WS'||category==='WD'?'女':'男', doubles=category.endsWith('D');
    const mk=(id,label,level,g)=>normalizeP(makePlayer(label,g,20,'右手','balanced',level,rng(572+id.length),id));
    const ownPeople=Array.from({length:doubles?2:1},(_,i)=>
      mk('qa-own-'+i,i?'纳伊玛 QA':'Alexander 多语超长测试球员姓名',level,sex));
    const rate=(p,n)=>{for(const key of Object.keys(p.attrs))p.attrs[key]=n;p.fitness=98;return p};
    ownPeople.forEach(p=>rate(p,level));
    S.club.roster.push(...ownPeople);
    const own=unit(category,ownPeople,50,'my');
    const pool=c.teams.slice(0,count-1).map((team,i)=>{
      const ps=team.roster.filter(p=>p.gender===sex).slice(0,doubles?2:1).map((p,k)=>{
        p.name='赛事对手 '+String(i+1)+(k?' 搭档':'');
        p.injury=0;
        return rate(p,other);
      });
      return unit(category,ps,50,team.id);
    });
    const event={id:'stage321-qa',week:S.week,wn:weekNo(),name:'翠湖移动端公开赛',prize:3600,tier:0,code:'local',draw:size};
    const j=makePersonal14(event,category,own,pool);
    c.queue=[j,structuredClone(j)];
    c.queue[1].event.id='untouched';
    S.seed=seed;
    prime14();
    view='events';save();render();
  }, {category,seed,level,other,size,count});
}

const running = page=>page.getByRole('button',{name:'模拟整个项目',exact:true});
const result = page=>page.locator('#event321 [data-result321]');
const snapshot = page=>page.evaluate(()=>{
  const j=cp14().queue[0],c=cp14(), own=j.own;
  return { week:S.week, seed:S.seed, winner:j.winner, done:j.done, own, cash:S.cash, trophies:S.trophies,
    rounds:j.rounds, history:S.history.map(h=>h.report), rank:c.rank, ledger:S.club.business16.records,
    queue:c.queue.length, tail:c.queue[1], teamStats:c.teams.map(t=>t.roster.map(p=>[p.id,p.matches,p.fitness])),
    ownStats:S.club.roster.map(p=>[p.id,p.matches,p.fitness,p.injury,p.exp]) };
});

test('整项目与逐场 quick14 的种子、比赛历史、积分、奖金及队列一致',async t=>{
  const a=await open(t),b=await open(t);
  for(const q of [a,b]) await fixture(q.page,{category:'WD',level:98,other:32,seed:2093});
  await b.page.evaluate(()=>{while(!cp14().queue[0].done)quick14()});
  await running(a.page).click();
  await result(a.page).waitFor();
  assert.deepEqual(await snapshot(a.page),await snapshot(b.page));
  const archive=await a.page.evaluate(()=>cp14().results[0].archive321);
  assert.equal(archive.outcome,'冠军');
  assert.equal(archive.matches.length,5);
  assert.equal(archive.receipt.prize,3600);
  assert.ok(archive.matches.every(item=>item.match.games.length>=2));
  assert.deepEqual(a.errors,[]);
});

test('逐场检查点、重复点击、写入失败、刷新与最终奖金只入账一次',async t=>{
  const {page,errors}=await open(t);
  await fixture(page,{level:98,other:32});
  await page.evaluate(()=>{
    window.saveWrites321=0;
    window.originalSet321=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){
      if(key===KEY&&++window.saveWrites321>=2)throw new DOMException('QA denied','QuotaExceededError');
      return window.originalSet321.call(this,key,value);
    };
  });
  await running(page).click();
  await page.evaluate(()=>simulateEvent321());
  await page.getByText('模拟已暂停，最近保存的赛果仍在。',{exact:true}).waitFor();
  const partial=await snapshot(page);
  assert.equal(partial.done,false);
  assert.equal(partial.history.filter(x=>x.title.startsWith('翠湖移动端公开赛')).length,1,
    JSON.stringify({ titles:partial.history.map(h=>h.title), writes:await page.evaluate(()=>window.saveWrites321) }));
  await page.reload();
  await page.getByRole('button',{name:/继续游戏/}).click();
  assert.deepEqual(await snapshot(page),partial);
  await running(page).click();
  await result(page).waitFor();
  const finish=await snapshot(page);
  assert.equal(finish.queue,2);
  assert.equal(finish.week,partial.week);
  assert.equal(finish.ledger.filter(x=>x.label.startsWith('翠湖移动端公开赛 女单 ')).length,1);
  await page.evaluate(()=>simulateEvent321());
  assert.deepEqual(await snapshot(page),finish);
  assert.deepEqual(errors,[]);
});

test('旧版或其他标签在场次间改变主档后，本页停在已提交场次',async t=>{
  const {page,context}=await open(t);
  await fixture(page,{level:98,other:32});
  const other=await context.newPage();
  await other.goto(preview.url);
  await other.getByRole('button',{name:/继续游戏/}).click();
  await page.bringToFront();
  await page.evaluate(()=>{
    const original=window.requestAnimationFrame.bind(window);
    window.releaseEventFrame321=null;
    window.requestAnimationFrame=fn=>{
      if(window.holdNextEventFrame321){window.releaseEventFrame321=fn;return 999999}
      return original(fn);
    };
    const native=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){
      const result=native.call(this,key,value);
      if(key===KEY)window.holdNextEventFrame321=true;
      return result;
    };
  });
  await running(page).click();
  await page.waitForFunction(()=>!!window.releaseEventFrame321,null,{polling:100,timeout:8000});
  await other.evaluate(()=>{
    const existing=JSON.parse(unpack250(localStorage.getItem(KEY)));
    existing.cash+=123;
    localStorage.setItem(KEY,pack250(JSON.stringify(existing)));
  });
  await page.locator('#saveConflict314').waitFor();
  await page.evaluate(()=>window.releaseEventFrame321(performance.now()));
  assert.equal((await snapshot(page)).history.filter(x=>x.title.startsWith('翠湖移动端公开赛')).length,1);
  assert.equal(await page.evaluate(()=>JSON.parse(unpack250(localStorage.getItem(KEY))).cash), (await snapshot(page)).cash+123);
});

test('历史投影区分轮空、弃权、退赛及缺失的比分',()=>{
  const stages = [[{a:'mine',b:null,winner:'mine',bye250:true},{a:'old',b:'next',winner:'next'}],
    [{a:'mine',b:'next',winner:'next',status321:'withdrawn',statusSide321:'mine'}]];
  const qualified = (games)=>!!games;
  const report = eventResult321({done:true,winner:'next',rounds:stages},'mine',qualified);
  assert.equal(report.outcome,'退赛');
  assert.equal(report.elimination,'决赛');
  assert.deepEqual(report.ownMatches.map(m=>m.status),['bye','withdrawn']);
  stages[1][0].status321='walkover';
  assert.equal(eventResult321({done:true,winner:'next',rounds:stages},'mine',qualified).outcome,'弃权');
  stages[1][0]={a:'mine',b:'next',winner:'next',sets:[0,2],games209:[[5,15],[5,15]],scoreSource210:'legacy'};
  const last=eventResult321({done:true,winner:'next',rounds:stages},'mine',qualified).ownMatches.at(-1);
  assert.equal(last.games,null);
  const card=resultCard321(last,'决赛','男单','mine',id=>({name:id}),x=>x,()=> '');
  assert.match(card,/逐局比分资料不可用/);
  assert.doesNotMatch(card,/15 分/);
});

test('总决赛小组赛的负场与淘汰赛轮次分别判定，三局比分保留',()=>{
  const fixture={group250:{},done:true,winner:'my',rounds:[
    [{a:'my',b:'rival',winner:'rival'}],[{a:'my',b:'next',winner:'my'}],[{a:'my',b:'other',winner:'my'}],
    [{a:'my',b:'next',winner:'my'}],[{a:'my',b:'rival',winner:'my',sets:[2,1],games209:[[15,12],[10,15],[16,14]]}]
  ]};
  const make=()=>eventResult321(fixture,'my',()=>true);
  assert.equal(make().outcome,'冠军');
  assert.equal(make().elimination,null);
  assert.equal(make().ownMatches.at(-1).games.length,3);
  fixture.rounds[4][0].winner=fixture.winner='rival';
  assert.equal(make().outcome,'亚军');
  assert.equal(make().elimination,'决赛');
  fixture.rounds[3][0].winner='next';
  fixture.rounds[4][0].a='next';
  assert.equal(make().outcome,'止步半决赛');
  fixture.rounds[3][0].a='other';
  assert.equal(make().outcome,'小组赛出局');
});

test('创始人地方单打支持整项目模拟，结算后仍在本周结果页',async t=>{
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  t.after(()=>context.close());
  const page=await context.newPage();
  await page.goto(preview.url);
  await page.getByRole('button',{name:'开始新游戏',exact:true}).tap();
  await page.locator('#pname').fill('创始赛事 QA');
  await page.locator('#founderCountry240').selectOption('MAS');
  await page.getByRole('button',{name:'开始羽球生涯'}).tap();
  await page.getByRole('button',{name:'赛事',exact:true}).tap();
  await page.getByRole('button',{name:'报名赛事',exact:true}).tap();
  for(let i=0;i<3;i++)await page.getByRole('button',{name:/推进本周/}).first().tap();
  const week=await page.evaluate(()=>S.week);
  await running(page).tap();
  await result(page).waitFor();
  assert.equal(await page.evaluate(()=>S.week),week);
  assert.equal(await page.evaluate(()=>S.tournament.finished),true);
  assert.match(await page.locator('.event321receipt').textContent(),/此赛制无排名积分/);
  await page.reload();
  await page.getByRole('button',{name:/继续游戏/}).tap();
  await result(page).waitFor();
});

test('轮空晋级不产生虚构比分；实际下一场与完整签表可阅读',async t=>{
  const {page}=await open(t);
  await fixture(page,{size:32,count:27});
  assert.equal(await page.evaluate(()=>cp14().queue[0].rounds[0].some(m=>m.bye250&&m.winner===cp14().queue[0].own)),true);
  const card=page.locator('#event321 .event321card').filter({hasText:'轮空晋级'}).first();
  await card.waitFor();
  assert.equal(await card.locator('.event321gameWin').count(),0);
  await page.getByRole('button',{name:'完整签表'}).tap();
  assert.ok(await page.locator('#event321 .m5DrawRound').count());
  await page.getByRole('button',{name:'我方赛果'}).tap();
  await card.waitFor();
});

test('320px Chrome 三局实赛比分在各自列内对齐',async t=>{
  const {page}=await open(t,{width:320,height:740,touch:true});
  await fixture(page,{category:'WD',level:68,other:68});
  const played=await page.evaluate(()=>{
    const j=cp14().queue[0],slot=j.rounds[j.round].find(b=>[b.a,b.b].includes(j.own));
    const a=resolve14(j.units[j.own]),b=resolve14(j.units[slot.a===j.own?slot.b:slot.a]);
    for(let seed=1;seed<=48;seed++){
      const match=makeUnitMatch(a,b,seed);
      finishQuickMatch321(match);
      if(match.games.length!==3)continue;
      match.comp14=true;
      match.title=j.event.name+' · 三局回归';
      S.match=match;
      record14();
      return {seed,games:slot.games209};
    }
    return null;
  });
  assert.ok(played?.games?.length===3);
  const card=page.locator('#event321 .event321card').first();
  const columns=await card.locator('.event321side').evaluateAll(sides=>sides.map(side=>
    [...side.querySelectorAll('.event321score')].map(el=>({
      x:el.getBoundingClientRect().left, value:Number(el.textContent)
    }))));
  assert.deepEqual(columns[0].map(x=>x.x),columns[1].map(x=>x.x));
  assert.deepEqual(played.games,columns[0].map((x,i)=>[x.value,columns[1][i].value]));
  await screenshot(page,'three-games-portrait');
  await writeFile(new URL('three-games-portrait.json',reports),JSON.stringify({viewport:320,...played,columns},null,2)+'\n');
});

async function screenshot(page,name) {
  await page.screenshot({path:fileURLToPath(new URL(name+'.png',reports)),animations:'disabled'});
}

const screenCases=[
  ['first-round-portrait','首轮出局','三十二强',390,844,true,{level:25,other:98,seed:11713}],
  ['r16-portrait','止步十六强','十六强',320,740,true,{level:59,other:98,seed:22074},true],
  ['champion-portrait','冠军',null,390,844,true,{category:'WD',level:98,other:32,seed:2093}],
  ['champion-landscape','冠军',null,844,390,true,{category:'WD',level:98,other:32,seed:2093}],
  ['champion-desktop','冠军',null,1440,900,false,{category:'WD',level:98,other:32,seed:2093}]
];
for(const [name,outcome,round,width,height,touch,setup,soften] of screenCases){
  test('Chrome 赛果页 · '+name,async t=>{
    const {page,errors}=await open(t,{width,height,touch});
    await fixture(page,setup);
    if(soften)await page.evaluate(()=>{
      const j=cp14().queue[0],b=j.rounds[0].find(b=>[b.a,b.b].includes(j.own));
      const id=b.a===j.own?b.b:b.a;
      for(const p of resolve14(j.units[id]).players){for(const key of Object.keys(p.attrs))p.attrs[key]=20}
      save();
    });
    if(touch)await running(page).tap();else await running(page).click();
    await result(page).waitFor();
    assert.equal(await result(page).locator('h2').textContent(),outcome);
    if(round)assert.match(await result(page).textContent(),new RegExp(round));
    const data=await page.evaluate(()=>{
      const root=document.querySelector('#event321'),head=root.querySelector('[data-result321]'),
        cards=[...root.querySelectorAll('[data-event-body321] .event321card')];
      return {viewport:[innerWidth,innerHeight],bodyWidth:document.documentElement.scrollWidth,
        rootWidth:root.clientWidth,rootScroll:root.scrollWidth, heading:head.textContent,
        cards:cards.map(card=>({height:card.getBoundingClientRect().height,bottom:card.getBoundingClientRect().bottom,
          members:card.querySelector('.event321side').querySelectorAll('.event321person').length,
          winners:[...card.querySelectorAll('.event321markers b')].map(b=>b.textContent),
          scores:[...card.querySelectorAll('.event321gameWin')].map(s=>[s.textContent,getComputedStyle(s).textDecorationLine]),
          rows:[...card.querySelectorAll('.event321side')].map(row=>[...row.querySelectorAll('.event321score')]
            .map(n=>n.getBoundingClientRect().x))}))};
    });
    assert.equal(data.bodyWidth,width);
    assert.equal(data.rootWidth,data.rootScroll);
    assert.ok(data.cards.length&&data.cards.every(c=>c.rows.length===2&&JSON.stringify(c.rows[0])===JSON.stringify(c.rows[1])));
    assert.ok(data.cards.every(c=>c.winners.includes('胜')&&c.winners.includes('负')&&c.scores.length>=2&&c.scores.every(s=>s[1]==='underline')));
    if(setup.category==='WD')assert.ok(data.cards.every(c=>c.members===2));
    if(name==='champion-portrait')assert.ok(data.cards[1].bottom<height-60,
      'the first two complete doubles scores fit above phone navigation');
    await screenshot(page,name);
    const pick=(label)=>{const locator=page.getByRole('button',{name:label});return touch?locator.tap():locator.click()};
    await pick('全部赛果');
    await page.locator('#event321 .event321round summary').first().click();
    assert.ok(await page.locator('#event321 .event321round[open] .event321card').count());
    await pick('完整签表');
    assert.ok(await page.locator('#event321 .m5Draw').count());
    await pick('我方赛果');
    assert.deepEqual(errors,[]);
    await writeFile(new URL(name+'.json',reports),JSON.stringify(data,null,2)+'\n');
  });
}
