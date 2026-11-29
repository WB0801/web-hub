import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, X509Certificate } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from './browser-driver.mjs';
import { temporaryTLS } from './pwa-helpers.mjs';
import { startPreview } from '../tools/preview.mjs';

const previous = '81d264ad874463b803238262848c61ac9456b9f1';
const oldVersion = '3.0.0', candidateVersion = '3.1.0', rollbackVersion = '3.1.1';
const root = fileURLToPath(new URL('../', import.meta.url));
const evidence = fileURLToPath(new URL('../.artifacts/stage310/upgrade/', import.meta.url));
const hash = data => createHash('sha256').update(data).digest('hex');
const gitFile = path => execFileSync('git', ['show', previous + ':shuttle-dynasty/' + path],
  { cwd:root, maxBuffer:4e6 });
const voices = ['en-female','en-male','zh-female','zh-male'];
const continueGame = page => page.getByRole('button', { name:/继续游戏/ }).click();

async function activeCache(page, version) {
  const expected = 'shuttle-dynasty-v' + version;
  let current;
  for (let i = 0; i < 32; i++) {
    current = await page.evaluate(() => new Promise(resolve => {
      const controller = navigator.serviceWorker.controller;
      if (!controller) { resolve(null); return; }
      const channel = new MessageChannel();
      const timer = setTimeout(() => { channel.port1.close(); resolve(null); }, 400);
      channel.port1.onmessage = e => {
        clearTimeout(timer); channel.port1.close(); resolve(e.data.cache);
      };
      controller.postMessage({ type:'SD_CACHE_VERSION' }, [channel.port2]);
    }));
    if (current === expected) return current;
    await delay(225);
  }
  assert.equal(current, expected);
}

async function career(page, name) {
  await page.getByRole('button',{ name:'开始新游戏' }).click();
  await page.locator('#pname').fill(name);
  await page.locator('#founderCountry240').selectOption('MAS');
  await page.getByRole('button',{ name:'开始羽球生涯' }).click();
}

async function status(page) {
  return page.evaluate(() => ({ version:VERSION, target:update289.target, status:update289.status,
    blocked:updateBlocked289(), scope:navigator.serviceWorker.controller?.scriptURL }));
}

async function snapshot(page) {
  return page.evaluate(async () => {
    const digest = async value => value && Array.from(new Uint8Array(await crypto.subtle.digest(
      'SHA-256', new TextEncoder().encode(value))), v => v.toString(16).padStart(2,'0')).join('');
    const state = S, m = state.match;
    return { version:VERSION, saveVersion:state.version, name:state.player.name, created:state.created,
      week:state.week, seed:state.seed, cash:state.cash, intensity:state.intensity,
      match:m && { score:m.score, sets:m.sets, games:m.games, rallies:m.rallies, seed:m.seed,
        server:m.server, fitness:m.fitness, phase:m.phase },
      primary:await digest(localStorage.getItem(KEY)), recovery:await digest(localStorage.getItem(BACKUP19)) };
  });
}

async function checkUpdate(page) {
  await page.waitForFunction(() => !update289.checking);
  await page.evaluate(() => checkUpdate289(true));
  return status(page);
}

test('真实 HTTPS · 正式 V3.0.0 到 V3.1.0、语音、混用与回退演练', { timeout:120000 }, async t => {
  await mkdir(evidence, { recursive:true });
  const dir = await mkdtemp(join(tmpdir(),'shuttle-release-'));
  let server, browser;
  t.after(async () => {
    await browser?.close();
    await server?.close();
    await rm(dir,{ recursive:true,force:true });
  });
  const old = { html:gitFile('index.html'), sw:gitFile('sw.js') };
  const candidate = { html:await readFile(join(root,'index.html')), sw:await readFile(join(root,'sw.js')) };
  assert.equal(/const VERSION='([^']+)'/.exec(candidate.html.toString())?.[1], candidateVersion, 'release candidate version');
  assert.equal(/CACHE='shuttle-dynasty-v([^']+)'/.exec(candidate.sw.toString())?.[1], candidateVersion, 'release worker version');
  const rollback = { html:old.html.toString().replaceAll(oldVersion,rollbackVersion),
    sw:old.sw.toString().replace('shuttle-dynasty-v'+oldVersion,'shuttle-dynasty-v'+rollbackVersion) };
  for (const name of await readdir(root)) {
    if (/^(manifest\.webmanifest|.+\.(png|webp|svg))$/.test(name)) await cp(join(root,name),join(dir,name));
  }
  const audio = join(root,'referee','neural-v1');
  await cp(audio,join(dir,'referee','neural-v1'),{recursive:true}).catch(error => {
    throw Error('Run node tools/restore-voices.mjs or prepare the release audio bank first', {cause:error});
  });
  const publish = async (html,sw) => {
    await writeFile(join(dir,'index.html'),html);
    await writeFile(join(dir,'sw.js'),sw);
  };
  const shot = (page,name) => page.screenshot({path:join(evidence,name+'.png'),animations:'disabled'});
  await publish(old.html,old.sw);
  const { tls, cert } = await temporaryTLS(dir);
  const spki = new X509Certificate(cert).publicKey.export({format:'der',type:'spki'});
  server = await startPreview({ directory:dir,tls });
  browser = await launchBrowser({ trustedTestKey:createHash('sha256').update(spki).digest('base64') });
  const main = await browser.newContext(), playing = await browser.newContext();
  const page = await main.newPage(), stale = await main.newPage(), match = await playing.newPage();
  const errors=[];
  for (const p of [page,stale,match]) p.on('pageerror',e=>errors.push(e.message));
  const record={ browser:browser.version(), previous, originPath:new URL(server.url).pathname,
    sourceSHA256:{ old:Object.fromEntries(Object.entries(old).map(([k,v])=>[k,hash(v)])),
      candidate:Object.fromEntries(Object.entries(candidate).map(([k,v])=>[k,hash(v)])) } };

  await page.goto(server.url);
  assert.equal(await activeCache(page,oldVersion),'shuttle-dynasty-v'+oldVersion);
  await career(page,'旧版升级审查');
  record.old = await snapshot(page);
  assert.equal(record.old.saveVersion,oldVersion);
  await stale.goto(server.url);
  await continueGame(stale);
  await match.goto(server.url);
  await activeCache(match,oldVersion);
  await career(match,'中断续赛审查');
  await match.evaluate(() => setAudio231('muted',true));
  await match.getByRole('button',{name:'赛事',exact:true}).click();
  await match.getByRole('button',{name:'报名赛事',exact:true}).click();
  for (let i=0;i<3;i++) await match.getByRole('button',{name:/推进本周/}).first().click();
  await match.getByRole('button',{name:/进入下一场/}).click();
  await match.getByRole('button',{name:'开始比赛',exact:true}).click();
  await match.locator('#quickbtn').click();
  record.matchBefore = await snapshot(match);
  assert.ok(record.matchBefore.match.rallies>0);
  assert.equal(record.matchBefore.match.phase,'break');
  await shot(match,'01-old-match-break');

  await t.test('HTML 与 worker 的两种不同步顺序均不给出手动更新目标', async () => {
    await publish(old.html,candidate.sw);
    record.workerFirst=await checkUpdate(page);
    assert.equal(record.workerFirst.target,null);
    assert.match(record.workerFirst.status,/尚未同步/);
    assert.equal(await activeCache(page,oldVersion),'shuttle-dynasty-v'+oldVersion);
    await publish(candidate.html,old.sw);
    record.htmlFirst=await checkUpdate(page);
    assert.equal(record.htmlFirst.target,null);
    assert.match(record.htmlFirst.status,/尚未同步/);
    assert.equal(await activeCache(page,oldVersion),'shuttle-dynasty-v'+oldVersion);
  });

  await t.test('旧版比赛期间屏蔽刷新，空闲生涯经保存按钮升级并换缓存', async () => {
    await publish(candidate.html,candidate.sw);
    const busy = await checkUpdate(match);
    assert.equal(busy.target,candidateVersion);
    assert.equal(busy.blocked,true);
    assert.equal(await match.evaluate(() => applyUpdate289()),false);
    assert.deepEqual(await snapshot(match),record.matchBefore);
    const available = await checkUpdate(page);
    assert.equal(available.target,candidateVersion);
    assert.equal(available.blocked,false);
    await shot(page,'02-old-update-banner');
    // Make one unsaved in-memory edit. The authentic update action must persist it.
    await page.evaluate(() => { S.intensity='hard'; });
    assert.equal((await snapshot(page)).primary,record.old.primary);
    await page.locator('#sdUpdate289').getByRole('button',{name:'保存并更新'}).click();
    await page.waitForFunction(v=>VERSION===v,candidateVersion);
    await activeCache(page,candidateVersion);
    await continueGame(page);
    record.upgraded=await snapshot(page);
    assert.equal(record.upgraded.name,record.old.name);
    assert.equal(record.upgraded.created,record.old.created);
    assert.equal(record.upgraded.intensity,'hard');
    assert.notEqual(record.upgraded.primary,record.old.primary);
    assert.equal(record.upgraded.recovery,record.old.recovery);
    await shot(page,'03-candidate-home');
  });

  await t.test('关闭旧比赛页面后由新版本恢复比赛，推进并离线重启', async () => {
    await match.close();
    const resumed=await playing.newPage();
    resumed.on('pageerror',e=>errors.push(e.message));
    await resumed.goto(server.url);
    await activeCache(resumed,candidateVersion);
    await continueGame(resumed);
    record.matchRestored=await snapshot(resumed);
    assert.deepEqual(record.matchRestored.match,record.matchBefore.match);
    assert.equal(record.matchRestored.primary,record.matchBefore.primary);
    assert.equal(record.matchRestored.recovery,record.matchBefore.recovery);
    await resumed.evaluate(() => { resumeMatch(); skipInterval(); });
    record.matchProgress=await snapshot(resumed);
    assert.ok(record.matchProgress.match.rallies>record.matchBefore.match.rallies);
    assert.notEqual(record.matchProgress.primary,record.matchBefore.primary);
    assert.equal(record.matchProgress.saveVersion,candidateVersion);
    await playing.setOffline(true);
    await resumed.reload();
    await continueGame(resumed);
    assert.deepEqual(await snapshot(resumed),record.matchProgress);
    await shot(resumed,'04-offline-match-resumed');
  });

  await t.test('真实 V3.0.0 标签仍能写入，新标签停止提交并保留本页导出', async () => {
    assert.equal(await stale.evaluate(() => VERSION),oldVersion);
    await page.evaluate(() => setIntensity('hard'));
    const newer=await snapshot(page);
    await stale.evaluate(() => setIntensity('light'));
    await page.locator('#saveConflict314').waitFor({state:'visible'});
    const newerAfter=await snapshot(page);
    const oldWrite=await snapshot(stale);
    assert.equal(newerAfter.primary,oldWrite.primary);
    assert.notEqual(newerAfter.primary,newer.primary);
    assert.equal(newerAfter.intensity,'hard');
    assert.equal(oldWrite.intensity,'light');
    assert.equal(await page.evaluate(()=>save()),false);
    assert.equal((await snapshot(page)).primary,oldWrite.primary);
    const download=page.waitForEvent('download');
    await page.locator('#saveConflict314').getByRole('button',{name:'导出本页进度'}).click();
    const copy=JSON.parse(await readFile(await (await download).path(),'utf8'));
    assert.equal(copy.intensity,'hard');
    record.mixed={ candidateBefore:newer, candidateAfter:newerAfter, oldWrite, exportedIntensity:copy.intensity };
    await shot(page,'05-mixed-version-conflict');
    await stale.close();
    await page.reload();
    await continueGame(page);
    assert.equal((await snapshot(page)).intensity,'light');
  });

  await t.test('新版离线启动时四组真实语音从缓存解码并完成试听', async () => {
    await main.setOffline(true);
    await page.reload();
    await continueGame(page);
    const cacheName=await activeCache(page,candidateVersion);
    record.cached=await page.evaluate(async key=>{
      const c=await caches.open(key);
      return (await c.keys()).map(r=>new URL(r.url).pathname).sort();
    },cacheName);
    for (const id of voices) for (const ext of ['wav','json']) {
      assert.ok(record.cached.includes(record.originPath+'referee/neural-v1/'+id+'.'+ext));
    }
    assert.ok(!((await page.evaluate(()=>caches.keys())).includes('shuttle-dynasty-v'+oldVersion)));
    await page.bringToFront();
    await page.evaluate(() => {
      const button=document.createElement('button');
      button.id='release-audio-test'; button.textContent='审查试听'; document.body.prepend(button);
      button.onclick=()=>{ window.releaseAudioTest=audioUnlock1981(); };
    });
    await page.locator('#release-audio-test').click();
    record.voice=await page.evaluate(async () => {
      if (!await window.releaseAudioTest) throw Error('Browser AudioContext did not unlock');
      const output=[];
      for (const lang of ['en','zh']) for (const variant of ['female','male']) {
        const profile=voiceProfile292(lang,variant);
        const {index,buffer}=await bankLoad290(profile);
        output.push({ asset:profile.asset, id:profile.id, duration:buffer.duration,
          channels:buffer.numberOfChannels, clips:Object.keys(index).length });
      }
      document.getElementById('release-audio-test').remove();
      return output;
    });
    assert.deepEqual(record.voice.map(x=>x.asset),voices);
    assert.ok(record.voice.every(x=>x.clips>=32&&x.channels===1&&x.duration>1));
    await page.evaluate(() => { setAudio231('muted',false); sayScore235([7,5],true,'','en'); });
    await page.waitForFunction(() => voiceRecovery288.detail.en?.includes('试听完成'));
    record.preview=await page.evaluate(() => voiceRecovery288.detail.en);
    await main.setOffline(false);
  });

  await t.test('低版本 HTML 被现役 worker 拒绝，递增版本回退保留候选生涯', async () => {
    await page.evaluate(() => setIntensity('hard'));
    const before=await snapshot(page);
    assert.equal(before.saveVersion,candidateVersion);
    await publish(old.html,candidate.sw);
    await page.reload();
    await continueGame(page);
    assert.equal(await page.evaluate(()=>VERSION),candidateVersion);
    assert.deepEqual(await snapshot(page),before);
    record.lowerHtmlRejected=true;
    await publish(rollback.html,rollback.sw);
    const found=await checkUpdate(page);
    assert.equal(found.target,rollbackVersion);
    await expectRollbackNotice();
    await page.locator('#sdUpdate289').getByRole('button',{name:'保存并更新'}).click();
    await page.waitForFunction(v=>VERSION===v,rollbackVersion);
    await activeCache(page,rollbackVersion);
    await main.setOffline(true);
    await page.reload();
    await continueGame(page);
    const after=await snapshot(page);
    for (const key of ['name','week','created','seed','cash','intensity','match','recovery']) {
      assert.deepEqual(after[key],before[key],key);
    }
    assert.equal(after.version,rollbackVersion);
    assert.equal(await page.evaluate(() => typeof readCourtFrame315),'undefined');
    record.rollback={ before,after, cache:await activeCache(page,rollbackVersion), offline:true };
    await shot(page,'06-offline-rollback');
  });
  assert.deepEqual(errors,[]);
  await writeFile(join(evidence,'results.json'),JSON.stringify(record,null,2)+'\n');
  t.diagnostic(JSON.stringify({browser:record.browser, old:oldVersion, candidate:candidateVersion,
    rollback:rollbackVersion, voices:record.voice.length, cached:record.cached.length}));

  async function expectRollbackNotice() {
    assert.match(await page.locator('#sdUpdate289').textContent(),/关闭.*其他.*标签/);
    await shot(page,'07-candidate-update-guidance');
  }
});
