import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const directory = new URL(process.argv.includes('--long-career-comparison')
  ? '../.artifacts/stage311-performance/long-career-comparison/'
  : '../.artifacts/stage311-performance/', import.meta.url);
const source=await readFile(new URL('results.json', directory));
const raw = JSON.parse(source);
const median = values => {
  const sorted = values.slice().sort((a,b)=>a-b);
  if (!sorted.length) return null;
  const at = Math.floor(sorted.length/2);
  return sorted.length%2 ? sorted[at] : (sorted[at-1]+sorted[at])/2;
};
const sum = values => values.reduce((a,b)=>a+b,0);
const components = {
  json: row=>row.json||0,
  utf8: row=>row.utf8||0,
  compressionExclusive: row=>(row.packInclusive||0)-(row.packUtf8||0),
  primaryWrite: row=>row.primaryWrite||0,
  recoveryWrite: row=>row.recoveryWrite||0,
  rankBuild: row=>row.rankBuild||0,
  rankRecord: row=>row.rankRecord||0,
};
const scenarios = raw.scenarios.map(scenario => {
  const saves = scenario.saves||[];
  const totals = saves.map(row=>row.total);
  const total = sum(totals);
  const breakdown = Object.fromEntries(Object.entries(components).map(([name,select])=> {
    const times=saves.map(select), componentTotal=sum(times);
    return [name,{medianMs:median(times),sumMs:componentTotal,
      shareOfSavePercent:total ? componentTotal/total*100 : null}];
  }));
  const unassigned=total-sum(Object.values(breakdown).map(row=>row.sumMs));
  let lastRallies=scenario.beforeRallies ?? saves.find(row=>row.rallies!==undefined)?.rallies;
  let scoreChangedSaveCount=0;
  for(const row of saves) {
    if(row.rallies!==undefined && row.rallies>lastRallies)scoreChangedSaveCount++;
    if(row.rallies!==undefined)lastRallies=row.rallies;
  }
  const taskDetails=(scenario.longtasks||[]).map(task=> {
    const finish=task.start+task.duration;
    const overlaps=saves.filter(row=>row.at<finish && row.at+row.total>task.start);
    return {...task,saveCount:overlaps.length,saveSumMs:sum(overlaps.map(row=>Math.max(0,
      Math.min(finish,row.at+row.total)-Math.max(task.start,row.at))))};
  });
  const longest=taskDetails.slice().sort((a,b)=>b.duration-a.duration)[0]||null;
  const firstMatchSave=saves.find(row=>row.rallies!==undefined);
  const breakSave=saves.find(row=>['break','done'].includes(row.phase));
  return {label:scenario.label,wallMs:scenario.wallMs??null,detail:scenario.detail??null,
    saveCount:scenario.detail?.times?.length ?? saves.length,
    saveMedianMs:median(totals),saveMaxMs:totals.length?Math.max(...totals):null,
    nativeMedianMs:scenario.detail?.times?median(scenario.detail.times):null,
    saveSumMs:total,breakdown,unassignedMs:unassigned,
    ...Object.fromEntries(Object.entries(breakdown).flatMap(([name,stats])=>[
      [name+'MedianMs',stats.medianMs],[name+'SharePercent',stats.shareOfSavePercent]
    ])),
    scoreChangedSaveCount,primaryWriteCount:sum(saves.map(row=>row.primaryWriteCalls||0)),
    recoveryWriteCount:sum(saves.map(row=>row.recoveryWriteCalls||0)),
    rankBuildCount:sum(saves.map(row=>row.rankBuildCalls||0)),saveFailures:saves.filter(row=>row.failed).length,
    longTaskCount:scenario.longtasks?.length??null,
    longTasksOverlappingSave:taskDetails.filter(task=>task.saveCount>0).length,
    longestTask:longest,longTaskDetails:taskDetails,
    matchActiveToBreakMs:firstMatchSave&&breakSave ? breakSave.at+breakSave.total-firstMatchSave.at : null,
    longTaskMaxMs:scenario.longtasks?.length?Math.max(...scenario.longtasks.map(row=>row.duration)):null,
    frameCount:scenario.frames?.length??0,
    frameGapMaxMs:scenario.frames?.length?Math.max(...scenario.frames.map(row=>row.gap)):null,
  };
});
const report={sourceSHA256:createHash('sha256').update(source).digest('hex'),
  browser:raw.browser,utc:raw.utc,machine:raw.machine,scenarios};
await writeFile(new URL('summary.json',directory),JSON.stringify(report,null,2));
const keys=['label','wallMs','saveCount','scoreChangedSaveCount','saveMedianMs','nativeMedianMs','saveMaxMs',
  'saveSumMs','primaryWriteCount','recoveryWriteCount','rankBuildCount','saveFailures',
  'longTaskCount','longTasksOverlappingSave','longTaskMaxMs','matchActiveToBreakMs','frameCount','frameGapMaxMs'];
keys.push(...Object.keys(components).flatMap(name=>[name+'MedianMs',name+'SharePercent']));
const csv=[keys.join(','),...scenarios.map(row=>keys.map(key=>JSON.stringify(row[key]??'')).join(','))].join('\n')+'\n';
await writeFile(new URL('summary.csv',directory),csv);
console.log(csv);
