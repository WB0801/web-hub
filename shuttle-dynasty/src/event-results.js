const eventCheckpoint321 = Symbol('event checkpoint');

function roundTitle321(event, index) {
  if (event.group250 && index < 3) return '小组赛第 ' + (index + 1) + ' 场';
  const remaining = event.rounds.length - index;
  return {1:'决赛',2:'半决赛',3:'八强',4:'十六强',5:'三十二强',6:'六十四强'}[remaining] ||
    (event.rounds[index].length * 2) + '强';
}

function eventResult321(event, own, validGames) {
  const rounds = event.rounds.map((round, index) => ({
    title:roundTitle321(event,index),
    matches:round.flatMap(match => {
      if (!match.a && !match.b) return [];
      const bye = !!(match.bye250 || match.winner && (!match.a || !match.b));
      const status = bye ? 'bye' : ['withdrawn','walkover'].includes(match.status321) ? match.status321 :
        match.winner ? 'complete' : 'pending';
      const statusSide=match.statusSide321 || (['walkover','withdrawn'].includes(status) && match.winner &&
        [match.a,match.b].find(id=>id!==match.winner)) || null;
      const games = status==='complete' && match.scoreSource210!=='legacy' && validGames(match.games209,match.sets)
        ? match.games209 : null;
      return [{ ids:[match.a,match.b], winner:match.winner, status, statusSide,
        sets:match.sets, games, computer:match.scoreSource210==='quick', round:index }];
    })
  }));
  const ownMatches = rounds.flatMap(round => round.matches.filter(match=>match.ids.includes(own)));
  const finished = !!(event.done || event.finished);
  const played = ownMatches.filter(m=>m.status!=='pending');
  const losses = played.filter(m=>m.status!=='bye' && (
    (m.winner && m.winner!==own) ||
    (['withdrawn','walkover'].includes(m.status) && m.statusSide===own)));
  const loss = losses.at(-1);
  const exited=loss?.statusSide===own&&['withdrawn','walkover'].includes(loss.status);
  const eliminated=event.group250&&!exited?losses.findLast(m=>m.round>=3):loss;
  let outcome = '参赛中';
  if (loss?.status==='withdrawn' && loss.statusSide===own) outcome='退赛';
  else if (loss?.status==='walkover' && loss.statusSide===own) outcome='弃权';
  else if (finished && event.winner===own) outcome='冠军';
  else if (eliminated && eliminated.round===event.rounds.length-1) outcome='亚军';
  else if (finished && event.group250 && !eliminated) outcome='小组赛出局';
  else if (eliminated) {
    const round = rounds[eliminated.round].title;
    outcome = eliminated.round===0 ? '首轮出局' : '止步'+round;
  } else if (finished) outcome='成绩资料不可用';
  const elimination = eliminated ? rounds[eliminated.round].title :
    finished && event.group250 && outcome==='小组赛出局' ? '小组赛' : null;
  return { rounds, ownMatches:played, finished, outcome, elimination };
}

function resultCard321(match, round, category, own, participant, escape, flag, advanced=false) {
  const status = { bye:'轮空晋级', withdrawn:'退赛',walkover:'弃权', pending:'待比赛' }[match.status] ||
    (match.computer ? '电脑赛果' : '');
  const tone = advanced ? 'advance' : {bye:'bye',withdrawn:'withdrawn',walkover:'walkover'}[match.status] || 'standard';
  const sides = match.ids.map((id,side)=>{
    if (!id && match.status==='bye') return '';
    const person = id ? participant(id) : null;
    const won = !!id && match.winner===id;
    const label = id===own ? '我方' : '';
    const result = id && match.statusSide===id ? status : won && match.status!=='bye' ? '胜' :
      match.winner && match.status==='complete' ? '负' : '';
    const members = Array.isArray(person?.members)&&person.members.length ? person.members :
      [{name:person?.name||'待定'}];
    const names = members.map(p=>'<span class="event321person">'+(p?.country?flag(p.country):'')+
      '<span>'+escape(p?.name||'姓名资料不可用')+'</span></span>').join('');
    const points = [0,1,2].map(i=>{
      const pair=match.games?.[i],g=Array.isArray(pair)&&pair.length===2&&pair.every(n=>
        Number.isInteger(n)&&n>=0&&n<=21)?pair:null,win=g && g[side]>g[1-side];
      return '<span class="event321score'+(win?' event321gameWin':'')+'"'+(g?
        ' aria-label="第 '+(i+1)+' 局 '+g[side]+' 分'+(win?'，胜局':'')+'"' : ' aria-hidden="true"')+'>'+
        (g?g[side]:'')+'</span>';
    }).join('');
    return '<div class="event321side'+(won?' event321winner':'')+'"><div class="event321identity">'+names+
      '<span class="event321markers">'+[
        Number.isInteger(person?.seed)&&person.seed>0?'<span aria-label="'+person.seed+' 号种子">#'+person.seed+'</span>':'',
        label?'<span>'+label+'</span>':'',result?'<b>'+result+'</b>':'',
        label&&advanced?'<span class="m322Advance">晋级</span>':''
      ].join('')+'</span></div>'+points+'</div>';
  }).join('');
  const missing = !match.games && match.status==='complete' ?
    '<p class="event321source">'+(Array.isArray(match.sets)?escape(match.sets.join('–'))+' 局 · ':'')+'逐局比分资料不可用</p>' : '';
  return '<article class="event321card" data-result-tone="'+tone+'"><div class="event321cardHead"><span>'+escape(round)+' · '+
    escape(category)+'</span>'+(status?'<span>'+status+'</span>':'')+'</div>'+sides+missing+'</article>';
}

// Classic-script adapters. The lifecycle stays on the game thread; the event
// engine methods perform the same mutations as a manually simulated match.
const eventRun321 = { active:false, message:'', saved:0 };

function personalEvent321() {
  if (!S) return null;
  if (!S.club && S.tournament) return { event:S.tournament, own:'p1', type:'founder',
    category:S.player.gender==='女'?'女单':'男单', name:S.tournament.name, units:S.tournament.players };
  if (S.club?.cup) {
    const event=S.club.cup;
    return { event, own:event.own, type:'cup', category:CAT[event.cat], name:event.name, units:event.units };
  }
  const event=S.club?.comp14?.queue?.[0];
  return event?.kind==='personal' && event.own ? { event, own:event.own, units:event.units,
    type:'queue', category:CAT[event.cat], name:event.event.name } : null;
}

function eventPointsRecorded321(j) {
  const eventId=j.event.id||'legacy-'+S.week+'-'+j.event.name;
  const row=cp14().rank[j.own]?.records?.find(r=>r.week===S.week&&r.eventId===eventId);
  return Number.isFinite(row?.points)?row.points:null;
}

function eventReceipt321(data) {
  const j=data.event;
  if (data.type==='queue') {
    if (j.receipt321) return j.receipt321;
    const label=j.event.name+' '+data.category+' '+j.finish;
    const rows=S.club.business16?.records?.filter(r=>r.week===S.week&&r.label===label)||[];
    return {points:eventPointsRecorded321(j),prize:rows.length===1?rows[0].amount:null};
  }
  const settled=data.type==='founder'?j.finished:j.paid;
  return {points:null,prize:settled?(j.winner===data.own?j.prize:0):null};
}

function eventPerson321(data,id) {
  const q=data.units[id];
  if (!q) return {name:'姓名资料不可用'};
  const active=data.type==='queue'?resolve14(q)?.players:
    data.type==='cup'?(q.own?q.ids?.map(playerBy):q.players):[q];
  const parts=q.ids?.length===2?String(q.name||'').split(/[／/]/).map(s=>s.trim()):[];
  const people=active?.every(Boolean)&&active.length?active:null;
  const members=people?people.map(p=>({name:p.name,country:p.country219||null})):
    parts.length===2&&parts.every(Boolean)?parts.map(name=>({name,country:null})):null;
  return {name:q.name||'姓名资料不可用',seed:q.seed321,members};
}

function eventArchive321(j) {
  const data={event:j,own:j.own,units:j.units,type:'queue',category:CAT[j.cat]};
  const report=eventResult321(j,j.own,legalGames210);
  const ids=new Set([j.own,...report.ownMatches.flatMap(m=>m.ids.filter(Boolean))]);
  return { outcome:report.outcome, elimination:report.elimination, receipt:eventReceipt321(data), own:j.own,
    players:Object.fromEntries([...ids].map(id=>[id,eventPerson321(data,id)])),
    matches:report.ownMatches.map(match=>({match,title:report.rounds[match.round].title})) };
}

function eventHistory321(row) {
  const archive=Array.isArray(row.archive321?.matches)?row.archive321:null;
  return '<details class="event321history"><summary><span>'+esc(row.name)+' · '+esc(row.cat)+
    '<small>'+esc(fmtWeek(row.week))+' · '+esc(row.detail)+'</small></span><b>'+
    esc(archive?.outcome||row.result)+'</b></summary>'+
    (archive?eventReceiptMarkup321(archive.receipt||{},'queue')+
      archive.matches.filter(item=>Array.isArray(item?.match?.ids)&&item.match.ids.length===2)
       .map(({match,title})=>resultCard321(match,title,row.cat,archive.own,id=>archive.players?.[id],esc,flag219)).join(''):
      '<p class="event321source">本条旧记录的逐轮比分、积分与奖金资料不可用。</p>')+'</details>';
}

function eventReceiptMarkup321(receipt,type) {
  return '<dl class="event321receipt"><div><dt>排名积分</dt><dd>'+
    (type==='queue'?(Number.isFinite(receipt.points)?'+'+receipt.points.toLocaleString():'资料不可用'):
      '此赛制无排名积分')+'</dd></div><div><dt>奖金</dt><dd>'+
    (Number.isFinite(receipt.prize)?esc(money(receipt.prize)):'资料不可用')+'</dd></div></dl>';
}

function eventPage321() {
  const data=personalEvent321();
  const report=eventResult321(data.event,data.own,legalGames210);
  const own=eventPerson321(data,data.own);
  const names=own.members?.map(p=>p.name)||[own.name];
  const next=report.rounds[data.event.round]?.matches.find(m=>m.ids.includes(data.own)&&m.status==='pending');
  const tone=report.outcome==='冠军'?'title':['弃权','退赛'].includes(report.outcome)?'withdrawn':report.elimination?'out':'standard';
  const status=report.finished?'<div class="event321finish" data-result-tone="'+tone+'" data-result321 tabindex="-1"><div><small>我方成绩</small>'+
    '<h2>'+esc(report.outcome)+'</h2></div><span>'+names.map(name=>'<span>'+esc(name)+'</span>').join('')+
    (report.elimination?'<small>淘汰轮次 · '+esc(report.elimination)+'</small>':'')+'</span></div>'+
    eventReceiptMarkup321(eventReceipt321(data),data.type):
    '<div class="event321next"><strong>'+esc(own.name||'姓名资料不可用')+'</strong>'+
    (next?'<span>'+esc(report.rounds[data.event.round].title)+' · 对阵 '+esc(eventPerson321(
      data,next.ids.find(id=>id!==data.own)).name)+'</span>':'')+'</div>';
  const actions=report.finished?btn(data.type==='queue'&&cp14().queue.length>1?'确认结果 · 下一项目':
    '确认结果 · 结束本周','confirmEvent321()','primary'):
    btn(S.match?'返回比赛':'进入下一场','openEventMatch321()','primary',eventRun321.active)+
    btn('快速模拟下一场','simulateEvent321(true)','',eventRun321.active)+
    btn('模拟整个项目','simulateEvent321()','',eventRun321.active);
  return '<article id="event321" class="event321"><h1>'+esc(data.name)+' <small>'+esc(data.category)+'</small></h1>'+
    status+'<div class="event321actions">'+actions+'</div><p data-event-progress321 role="status"'+
    (eventRun321.message?'':' hidden')+'>'+esc(eventRun321.message)+'</p>'+
    (eventRun321.message&&!eventRun321.active&&!report.finished?
      '<button class="small" onclick="exportMemory314()">导出本页进度</button>':'')+
    '<div class="event321tabs" role="group" aria-label="赛事赛果视图">'+
    [['own','我方赛果'],['all','全部赛果'],['draw','完整签表']].map(([key,label])=>
      '<button type="button" data-event-mode321="'+key+'" aria-pressed="'+(key==='own')+
      '" onclick="showEventMode321(\''+key+'\')">'+label+'</button>').join('')+
    '</div><section data-event-body321>'+eventBody321(data,report,'own')+'</section></article>';
}

function eventBody321(data,report,mode) {
  const card=(match, title)=>{
    const knockout=!data.event.group250||match.round>=3;
    const advanced=knockout&&match.round<data.event.rounds.length-1&&match.status==='complete'&&match.winner===data.own;
    return resultCard321(match,title,data.category,data.own,id=>eventPerson321(data,id),esc,flag219,advanced);
  };
  if (mode==='own') return report.ownMatches.map(m=>card(m,report.rounds[m.round].title)).join('')||
    '<p class="event321source">暂无已完成的我方场次。</p>';
  if (mode==='all') return report.rounds.map(r=>{
    const matches=r.matches.filter(m=>m.status!=='pending');
    return matches.length?'<details class="event321round"><summary>'+esc(r.title)+' · '+matches.length+
      ' 场</summary>'+matches.map(m=>card(m,r.title)).join('')+'</details>':'';
  }).join('')||'<p class="event321source">暂无已完成的场次。</p>';
  const event=data.event, clean={...event,rounds:event.rounds.map(round=>round.map(m=>
    m.scoreSource210==='legacy'?{...m,games209:null,scoreSource210:null}:m))};
  if (data.type==='queue') return bracket14(clean);
  return '<div class="m5DrawOld">'+drawBracket209(clean,data.own,data.units,report.finished,data.category)+
    '</div>'+m5DrawMarkup284(clean,data.own,data.units,report.finished,data.category);
}

function showEventMode321(mode) {
  if (!['own','all','draw'].includes(mode)) return;
  const root=document.getElementById('event321'),data=personalEvent321();
  if (!root||!data) return;
  for(const button of root.querySelectorAll('[data-event-mode321]')) {
    button.setAttribute('aria-pressed',String(button.dataset.eventMode321===mode));
  }
  root.querySelector('[data-event-body321]').innerHTML=eventBody321(data,
    eventResult321(data.event,data.own,legalGames210),mode);
}

function finishQuickMatch321(match) {
  for(let i=0;match.phase!=='done'&&i<140;i++){
    if(match.phase!=='live'){match.phase='live';beginSegment(match)}
    awardRally(match,makeRally(match));
  }
  if(match.phase!=='done') throw Error('match guard');
}

function launchEventMatch321(data,mode) {
  if(data.type==='queue') return launch14(mode);
  if(data.type==='cup') return launchCupMatch(mode);
  return startOwnMatch(mode);
}

function openEventMatch321() {
  const data=personalEvent321();
  if(!data||eventRun321.active||!checkSaveBaseline314())return;
  if(S.match)go('match');
  else launchEventMatch321(data);
}

function confirmEvent321() {
  const data=personalEvent321();
  if(!data||eventRun321.active||!checkSaveBaseline314())return;
  eventRun321.message='';
  if(data.type==='queue') close14();
  else if(data.type==='cup') closeCup();
  else endTournament();
}

function eventProgress321() {
  const status=document.querySelector('[data-event-progress321]');
  if(status){status.hidden=false;status.textContent=eventRun321.message}
  for(const button of document.querySelectorAll('#event321 .event321actions button'))button.disabled=true;
}

function eventBoundary321() {
  // Give the progress status a paint opportunity between matches. Hidden tabs
  // resume from this same committed step when the browser resumes animation.
  return new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)));
}

async function simulateEvent321(single=false) {
  let data=personalEvent321();
  if(!data||data.event.done||data.event.finished||eventRun321.active||!checkSaveBaseline314())return false;
  stopRun();
  eventRun321.active=true;
  eventRun321.saved=0;
  eventRun321.message='正在模拟'+data.category+'，每场结束后保存。';
  eventProgress321();
  let expected=S,completed=false;
  try {
    const limit=single?1:data.event.rounds.length+1;
    for(let i=0;i<limit;i++){
      await eventBoundary321();
      if(S!==expected||view!=='events'||!document.getElementById('event321')||!checkSaveBaseline314())break;
      // Keep the last committed in-memory graph while settling one match. No
      // engine, renderer, or other event is entered between settlement and save.
      S=structuredClone(expected);
      try{
        data=personalEvent321();
        if(!S.match)launchEventMatch321(data,eventCheckpoint321);
        if(S.match){
          finishQuickMatch321(S.match);
          recordMatch(eventCheckpoint321);
          if(S.match) throw Error('missing result transition');
        }else if(!(data.event.done||data.event.finished)){
          if(data.type==='queue')progressPersonal14(data.event);
          else if(data.type==='cup')progressCup();
          if(!(data.event.done||data.event.finished))throw Error('missing next match');
        }
        if(!save()||!checkSaveBaseline314())throw Error('event checkpoint could not be verified');
      }catch(error){
        S=expected;
        throw error;
      }
      expected=S;
      eventRun321.saved++;
      completed=!!(data.event.done||data.event.finished);
      eventRun321.message=completed?'':'已保存 '+eventRun321.saved+' 场，正在准备下一场。';
      if(completed)break;
      eventProgress321();
    }
    if(!completed&&eventRun321.saved>0&&single) eventRun321.message='';
    else if(!completed&&!single&&!saveSafety314.conflict) eventRun321.message='模拟已暂停，最近保存的赛果仍在。';
  }catch(error){
    console.warn('Event simulation stopped:',error.message);
    eventRun321.message='模拟已暂停，最近保存的赛果仍在。';
  }finally{
    eventRun321.active=false;
    if(saveSafety314.conflict)eventRun321.message='';
    if(S===expected&&view==='events'&&document.getElementById('event321')){
      render();
      if(completed){
        const heading=document.querySelector('[data-result321]');
        heading?.focus({preventScroll:true});
        heading?.scrollIntoView({block:'nearest'});
      }
    }
    updateUI289();
  }
  return completed;
}

export { eventResult321, resultCard321 };
