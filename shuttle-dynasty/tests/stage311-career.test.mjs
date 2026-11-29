import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from './browser-driver.mjs';
import { startPreview } from '../tools/preview.mjs';

let browser,server;
const currentVersion = JSON.parse(await readFile(new URL('../package.json', import.meta.url))).version;
const read = async (name, packed=false) => gunzipSync(await readFile(new URL(
  './fixtures/stage311/'+name+(packed?'.packed.txt.gz':'.json.gz'),import.meta.url))).toString();
const screenshots=new URL('../.artifacts/stage311/career/',import.meta.url);
const screenshot=async(p,name)=>{await mkdir(screenshots,{recursive:true});await p.screenshot({path:fileURLToPath(new URL(name+'.png',screenshots))})};
before(async()=>{server=await startPreview();browser=await launchBrowser()});
after(async()=>{await browser?.close();await server?.close()});
async function load(t,name,packed=true) {
  const context=await browser.newContext({serviceWorkers:'block'});
  t.after(()=>context.close());
  const p=await context.newPage();await p.goto(server.url);
  await p.evaluate(raw=>localStorage.setItem(KEY,raw),await read(name,packed));
  await p.reload();await p.getByRole('button',{name:/继续游戏/}).click();
  return p;
}
test('V2.5 SDZ250 compressed local key migrates with identity, money and ledger intact',async t=>{
  const old=JSON.parse(await read('v2.5-compressed'));
  assert.ok((await read('v2.5-compressed',true)).startsWith('SDZ250:'));
  const p=await load(t,'v2.5-compressed',true);
  const state=await p.evaluate(()=>SDTest.getState());
  for(const k of ['created','week','cash','trophies']) assert.equal(state[k],old[k],k);
  assert.deepEqual(state.club.business16.records,old.club.business16.records);
  assert.deepEqual(state.club.roster.map(p=>p.id),old.club.roster.map(p=>p.id));
  assert.equal(state.version,currentVersion);
  assert.equal(state.club.comp14.teams.length,120);
});
test('V2.9 team queue and five representatives survive interruption and score resumes',async t=>{
  const old=JSON.parse(await read('v2.9-team-live'));
  const p=await load(t,'v2.9-team-live',true);
  let state=await p.evaluate(()=>SDTest.getState());
  assert.equal(old.match.phase,'break');
  for(const key of ['seed','score','sets','games','fitness','phase','rallies','server'])
    assert.deepEqual(state.match[key],old.match[key],key);
  assert.deepEqual(state.club.comp14.queue,old.club.comp14.queue);
  assert.equal(Object.keys(state.club.comp14.queue[0].line).length,5);
  await screenshot(p,'v29-resumed-team');
  await p.evaluate(()=>{resumeMatch();skipInterval();stopRun()});
  const progressed=await p.evaluate(()=>({rallies:S.match.rallies,games:S.match.games,seed:S.match.seed,queue:cp14().queue}));
  assert.ok(progressed.rallies>old.match.rallies);
  await p.reload();await p.getByRole('button',{name:/继续游戏/}).click();
  assert.deepEqual(await p.evaluate(()=>({rallies:S.match.rallies,games:S.match.games,seed:S.match.seed,queue:cp14().queue})),progressed);
});
test('team registration rejects two projects, supports cancel and freezes queued representatives',async t=>{
  const p=await load(t,'v2.9-team-live');
  const result=await p.evaluate(()=>{
    stopRun();S.match=null;cp14().queue=[];const e=teamEvents293().find(e=>e.week===S.week);
    delete cp14().teamEntries293[e.id];
    const ids={};for(const k of CATS)ids[k]=myUnits(k)[0].id;
    const invalid=teamUpdate293(e,'MS','missing');
    for(const k of CATS.slice(0,2))if(teamUpdate293(e,k,ids[k]))throw Error('setup');
    const two=teamConfirm293(e,true);
    teamUpdate293(e,CATS[2],ids[CATS[2]]);
    const three=teamConfirm293(e,true),entered=teamEntry293(e).entered;
    teamConfirm293(e,false);const cancelled=teamEntry293(e).entered;
    for(const k of CATS)teamUpdate293(e,k,ids[k]);
    teamConfirm293(e,true);
    const healthPlayer=playerBy(myUnits('MS')[0].ids[0]);
    healthPlayer.injury=2;
    const healthy=Object.keys(teamLine293(e));
    healthPlayer.injury=0;
    const plan=weeklyPlan276(),line=JSON.stringify(plan.cup.line);
    const overlap=[...plan.validByEvent.values()].flatMap(m=>[...m.values()].flatMap(u=>u.ids))
      .filter(id=>plan.cup.ownIds.has(id));
    const job=executeCup276(plan.cup);cp14().queue.push(job);prime14();
    const queued=copy(job.cup.line293);
    const lockedUpdate=teamUpdate293(e,'MS','');
    // Mutate both the registration source and this tie's working copy.
    // Later ties must still inherit the original cup-level representative snapshot.
    teamEntry293(e).line.MS='changed-source';
    job.line.MS.name='changed-working-line';
    return {invalid,two,three,entered,cancelled,healthy,overlap,line:JSON.parse(line),
      queued,afterMutation:job.cup.line293,lockedUpdate,queue:cp14().queue.length};
  });
  assert.match(result.invalid,/有效/);assert.match(result.two,/三个/);
  assert.equal(result.three,'');assert.equal(result.entered,true);assert.equal(result.cancelled,false);
  assert.ok(!result.healthy.includes('MS'));assert.ok(!result.healthy.includes('MD'));
  assert.deepEqual(result.overlap,[]);assert.deepEqual(result.queued,result.line);assert.equal(result.queue,1);
  assert.match(result.lockedUpdate,/不可/);assert.deepEqual(result.afterMutation,result.queued);
});
test('annual handover ages athletes, retires a boundary AI and replaces its roster slot',async t=>{
  const p=await load(t,'cross-season-before');
  const result=await p.evaluate(()=>{
    const team=cp14().teams[0],old=team.roster[0],id=old.id;
    old.age=bio17(old).retireAge-1;
    const before=S.player.age,seasons=life17().seasons.length,total=team.roster.length;
    finish14();
    return {week:S.week,before,age:S.player.age,seasons,after:life17().seasons.length,total,
      newTotal:team.roster.length,oldId:id,newId:team.roster[0].id,
      retired:old.retired,newAge:team.roster[0].age,league:cp14().league.season};
  });
  assert.equal(result.week,53);assert.equal(result.age,result.before+1);
  assert.equal(result.after,result.seasons+1);assert.equal(result.total,result.newTotal);
  assert.notEqual(result.oldId,result.newId);assert.ok(result.newAge<30);assert.equal(result.league,2);
  await screenshot(p,'annual-handover');
});
test('constructed cup final awards tier prize and trophy exactly once',async t=>{
  const p=await load(t,'v2.9-team-live');
  const r=await p.evaluate(()=>{
    stopRun();S.match=null;const j=cp14().queue[0];
    // A boundary fixture for final settlement, with the real team's locked line.
    j.cup.round=2;j.cup.rounds[2]=[{a:'my',b:j.opp}];j.cup.tier295=2;
    j.score=[3,1];j.done=false;
    const cash=S.cash,trophies=S.trophies;
    finishTeam14(j);const first=[S.cash,S.trophies];finishTeam14(j);
    return {cash,trophies,first,second:[S.cash,S.trophies]};
  });
  assert.deepEqual(r.first,[r.cash+7800,r.trophies+1]);assert.deepEqual(r.second,r.first);
});
test('W157 long career is loadable, has annual archives and balanced journal',async t=>{
  const p=await load(t,'long-career',true);
  const r=await p.evaluate(()=>{
    const b=business16();let cash=b.opening;
    for(const row of b.records){cash+=row.amount;if(row.balance!==cash)throw Error('Ledger discontinuity')}
    const prior=S.cash;settle16();const once=S.cash;settle16();
    return {week:S.week,seasons:life17().seasons.length,teams:cp14().teams.length,
      cash,prior,once,twice:S.cash,settled:b.settled.filter(w=>w===S.week).length};
  });
  assert.equal(r.week,157);assert.ok(r.seasons>=3);assert.equal(r.teams,120);
  assert.equal(r.cash,r.prior);assert.equal(r.twice,r.once);assert.equal(r.settled,1);
  await screenshot(p,'long-career-home');
});
