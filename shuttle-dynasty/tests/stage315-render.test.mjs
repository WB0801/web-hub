import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from './browser-driver.mjs';
import { startPreview } from '../tools/preview.mjs';
import { unpack250 } from '../src/sdz250.js';

const base = 'a1797c1';
const project = new URL('../', import.meta.url);
const evidence = new URL('.artifacts/stage315/visual/', project);
const baseline = execFileSync('git', ['show', base + ':shuttle-dynasty/index.html'], {
  cwd: fileURLToPath(project), maxBuffer: 4e6
});
const referenceVersion = /const VERSION='([^']+)'/.exec(baseline.toString())[1];
const releaseVersion = JSON.parse(await readFile(new URL('package.json', project))).version;
let browser, server;
before(async () => {
  await mkdir(evidence, { recursive: true });
  server = await startPreview();
  browser = await launchBrowser({ args: ['--disable-accelerated-2d-canvas'] });
});
after(async () => { await browser?.close(); await server?.close(); });

async function open(t, variant, options = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 },
    serviceWorkers: 'block', ...options });
  t.after(() => ctx.close());
  if (variant === 'baseline') {
    await ctx.route(server.url, route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: baseline }));
  }
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date('2025-02-03T00:00:00.000Z'));
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(server.url);
  await page.evaluate(() => {
    createGame({ name: '渲染审查', gender: '男', age: 20, style: 'attack',
      hand: '左手', country: 'MAS', region: 'KL' }, 314159);
    S.created = '2025-02-03T00:00:00.000Z';
    setAudio231('muted', true);
  });
  return { page, errors };
}

function matrix({ category, seed, variant }) {
  const doubles = ['MD','WD','XD'].includes(category);
  const left = category.startsWith('W') ? '女' : '男';
  const right = category === 'XD' ? '女' : left;
  const player = (id, g, hand, n) => makePlayer(id, g, 20, hand,
    ['attack','defense','control','balanced'][n - 1], 60, rng(n), id);
  const a = [player('p1', left, '左手', 1), player('y', right, '右手', 3)];
  const b = [player('x', left, '右手', 2), player('z', right, '左手', 4)];
  const m = makeUnitMatch(unit(category, doubles ? a : a.slice(0,1), 50, 'my'),
    unit(category, doubles ? b : b.slice(0,1), 50, 'ai'), seed);
  m.title = category === 'WS' ? '区域星桥' : category === 'WD' ? '全国银翼' :
    category === 'XD' ? '马来西亚Super 500' : '青禾公开赛';
  S.match = m;
  if (category === 'XD') {
    S.club = { identity18: { color: '#709ae4', pattern: 'stripe', accent: '#f4f5e8' },
      away240: { color: '#155743', pattern: 'band', accent: '#709ae4' } };
    // Render the real match shell before adding the partial test-only club identity.
    const club = S.club;
    delete S.club;
    view = 'match'; render();
    S.club = club;
  } else { view = 'match'; render(); }
  const rows = [];
  const kinds = new Set(), roles = new Set();
  let matchId;
  const fires = { save:0, audio:0, score:0 };
  const original = [save, pulse1981, sayScore235];
  save = () => { fires.save++; };
  pulse1981 = () => { fires.audio++; };
  sayScore235 = () => { fires.score++; };
  const shot = (name) => {
    const r = run.rally, v = sampleVisual(r, run.elapsed, m);
    const inspect = () => JSON.stringify([S.match, S.seed, run.rally, run.approach246,
      localStorage.getItem(KEY), localStorage.getItem(BACKUP19)]);
    const before = inspect();
    drawCourt();
    drawCourt();
    const canvas = document.getElementById('court');
    const snapshot = (surface) => {
      const out = document.createElement('canvas');
      out.width = surface.width; out.height = surface.height;
      out.getContext('2d').drawImage(surface, 0, 0);
      return out;
    };
    const pixels = snapshot(canvas).toDataURL();
    const sameSurface = other => {
      if (snapshot(other).toDataURL() !== pixels) throw Error(name + ': repeat changed canvas');
    };
    let frame = null;
    if (variant === 'candidate') {
      if (typeof readCourtFrame315 !== 'function') return { missing: true };
      frame = readCourtFrame315();
      const isFrozen = value => !value || typeof value !== 'object' ||
        Object.isFrozen(value) && Object.values(value).every(isFrozen);
      if (!isFrozen(frame)) throw Error('frame is not recursively read-only');
      if (frame.version !== 1 || frame.match.category !== category || frame.match.phase !== m.phase) {
        throw Error('incorrect protocol metadata');
      }
      matchId ??= frame.match.id;
      if (frame.match.id !== matchId) throw Error('match ID changed with score or court side');
      if (frame.rally?.number !== (r ? m.rallies + 1 : undefined)) throw Error('rally number mismatch');
      if (frame.rally?.id && !frame.rally.id.startsWith(matchId + '/')) throw Error('missing match ID prefix');
      const event = v.ev || (r && ['approach','ready','serve'].includes(v.phase) ? r.events[0] : null);
      if (frame.event?.index !== (event ? r.events.indexOf(event) : undefined)) throw Error('event index mismatch');
      if (frame.event?.contact && JSON.stringify(frame.event.contact) !== JSON.stringify(event.from)) {
        throw Error('incorrect world-space contact');
      }
      if (frame.athletes.some((p,i) => p.hand !== courtPlayers(m)[i].hand ||
        JSON.stringify(p.position) !== JSON.stringify(v.pos[i]) ||
        JSON.stringify(p.drawPosition) !== JSON.stringify((v.renderPos1973 || v.pos)[i]))) {
        throw Error('incorrect athlete identity or position');
      }
      if (JSON.stringify(frame.shuttle) !== JSON.stringify(v.shuttle)) throw Error('shuttle mismatch');
      if (!readCourtFrame315() || Object.isFrozen(m.score) || (v.ev && Object.isFrozen(v.ev.from))) {
        throw Error('frame extraction froze engine input');
      }
      const renderer = createCourtRenderer315();
      renderer.mount(canvas);
      renderer.resize();
      renderer.draw(frame);
      sameSurface(canvas);
      const replacement = document.createElement('canvas');
      renderer.mount(replacement);
      renderer.resize();
      if (replacement.width !== 900 || replacement.height !== 490 || !renderer.draw(frame)) {
        throw Error('renderer did not attach to the replacement surface');
      }
      renderer.dispose();
      if (renderer.draw(frame) !== false) throw Error('disposed renderer still draws');
    }
    drawCourt();
    if (inspect() !== before) throw Error(name + ': repeat redraw changed state');
    sameSurface(canvas);
    return { name, pixels, frame, capture: ['pre','contact-serve','end-change'].includes(name),
      sample: { positions:v.pos, drawPositions:v.renderPos1973 ?? v.pos, poses:v.pose, shuttle:v.shuttle,
        phase:v.phase, fraction:v.frac, event:v.ev && [v.ev.kind,v.ev.actor,v.ev.receiver,v.ev.from],
        label:document.getElementById('courtlabel').textContent },
      state:{score:[...m.score], seed:m.seed, eventCount:r?.events.length ?? 0, rallies:m.rallies, flip:m.flip} };
  };
  function take(name) {
    const entry = shot(name);
    if (entry.missing) throw Error('read-only render frame API missing');
    rows.push(entry);
  }
  try {
    take('pre');
    m.phase = 'live';
    beginSegment(m);
    for (let point = 0; point < 18; point++) {
      const next = copy(m), r = makeRally(next);
      run.rally = { ...r, next, prev:idlePos(m) };
      const first = r.events[0], last = r.events.at(-1);
      if (point === 0) {
        run.approach246 = { r:run.rally, from:run.rally.prev, to:first.fromPos, elapsed:.4, duration:.8 };
        run.elapsed = 0;
        take('approach');
        run.approach246.elapsed = .8; take('ready');
        run.approach246 = null;
        run.elapsed = LEAD - .1; take('serve-preparation');
      }
      let elapsed = LEAD;
      for (const event of r.events) {
        const kind = strokeKey1972(event, m);
        if (!kinds.has(kind)) {
          run.elapsed = elapsed + Math.min(.00001,event.duration / 2);
          take('contact-' + kind);
          run.elapsed = elapsed + event.duration * .57;
          take('flight-' + kind);
          kinds.add(kind);
        }
        if (doubles && !roles.has('rotate') &&
            event.fromPos.some((_, i) => role1973(event, event.toPos, i) === 'rotate')) {
          run.elapsed = elapsed + event.duration * .4;
          take('rotation'); roles.add('rotate');
        }
        elapsed += event.duration;
      }
      if (point === 0) { run.elapsed = LEAD + r.total + .31; take('result-' + last.kind); }
      Object.assign(m, next);
      awardRally(m, r);
      if (m.phase !== 'live') { m.phase = 'live'; beginSegment(m); }
    }
    if (doubles && !roles.has('rotate')) {
      // An explicit visual boundary for seeds that never exchange the front role.
      // Retain the seeded event and alter only the temporary pair endpoints.
      const index = run.rally.events.findIndex(e => e.kind !== 'serve');
      const event = run.rally.events[index];
      const first = event.i * 2, second = first + 1, side = SIDE(event.i);
      event.fromPos[first] = { x:side * 2, y:-1 };
      event.fromPos[second] = { x:side * 5, y:1 };
      event.toPos[first] = { x:side * 5, y:-1 };
      event.toPos[second] = { x:side * 2, y:1 };
      run.elapsed = LEAD + run.rally.events.slice(0,index).reduce((s,e) => s + e.duration,0) + event.duration * .45;
      take('rotation-boundary');
      roles.add('constructed-rotate');
    }
    run.rally = null; run.elapsed = 0;
    m.set = 3; m.half = false; m.flip = false; m.score = [7,6]; m.sets = [1,1];
    awardRally(m, { winner:0, length:1, reason:'固定边界' });
    take('end-change');
    if (m.phase !== 'break' || !m.flip) throw Error('fixture did not cross end-change boundary');
    if (Object.values(fires).some(Boolean)) throw Error('drawing invoked a write or audio event');
    return { rows, kinds:[...kinds], roles:[...roles] };
  } finally {
    [save,pulse1981,sayScore235] = original;
    stopRun();
  }
}

for (const [category, seed] of [['MS',7],['WS',117],['MD',12345],['WD',19],['XD',51501]]) {
  test('V3.1.5A ' + category + ' fixed-seed canvas and engine parity', async t => {
    const results = {};
    for (const variant of ['baseline','candidate']) {
      const { page, errors } = await open(t, variant);
      results[variant] = await page.evaluate(matrix, { category, seed, variant });
      assert.deepEqual(errors, []);
      for (const row of results[variant].rows) {
        const img = Buffer.from(row.pixels.split(',')[1], 'base64');
        if (row.capture) {
          await writeFile(new URL(category + '-' + row.name + '-' + variant + '.png', evidence), img);
        }
        row.pixelSHA256 = createHash('sha256').update(img).digest('hex');
        delete row.pixels;
        delete row.capture;
      }
    }
    const { baseline: old, candidate } = results;
    const compare = run => run.rows.map(({ frame, ...row }) => row);
    assert.deepEqual(compare(candidate), compare(old));
    assert.ok(candidate.kinds.length >= 5);
    if (['MD','WD','XD'].includes(category)) {
      assert.ok(candidate.rows.some(row => row.name.startsWith('rotation') &&
        row.sample.poses.some(p => p.support1973?.role === 'rotate')));
    }
    await writeFile(new URL(category + '.json', evidence), JSON.stringify({ browser:browser.version(), base,
      category, seed, raster:'Chrome CPU Canvas', ...results }, null, 2) + '\n');
    t.diagnostic(JSON.stringify({ category, seed, comparedCanvases:candidate.rows.length,
      shotKinds:candidate.kinds, roles:candidate.roles }));
  });
}

test('V3.1.5A paused frame survives orientation; skip and reload preserve persisted match IDs and score', async t => {
  const results = {};
  for (const variant of ['baseline','candidate']) {
    const { page, errors } = await open(t, variant,
      { viewport:{width:390,height:844}, isMobile:true, hasTouch:true, deviceScaleFactor:1 });
    await page.evaluate(() => {
      const opponent = makePlayer('跨屏对手','男',20,'右手','defense',64,rng(13),'screen-opponent');
      S.match = newMatch(S.player,opponent,315085);
      S.match.title = '横竖屏固定比赛';
      S.match.phase = 'live';
      view = 'match';
      render();
      beginApproach246();
      run.approach246.elapsed = run.approach246.duration / 2;
      drawCourt();
      window.testCanvas315 = el93('court');
    });
    const state = () => page.evaluate(() => ({
      saved:localStorage.getItem(KEY), recovery:localStorage.getItem(BACKUP19),
      match:JSON.stringify(S.match), careerSeed:S.seed,
      id:typeof readCourtFrame315 === 'function' ? readCourtFrame315().match.id : null
    }));
    const pre = await state();
    const frame = () => page.evaluate(() => typeof readCourtFrame315 === 'function' ? readCourtFrame315() : null);
    const initial = await frame();
    for (const [width,height] of [[844,390],[390,844]]) {
      await page.setViewportSize({ width,height });
      await page.waitForFunction(portrait => matchMedia('(orientation:portrait)').matches === portrait, height>width);
      assert.equal(await page.evaluate(() => el93('court')===window.testCanvas315),true);
      assert.deepEqual(await frame(),initial);
    }
    assert.deepEqual(await state(),pre);
    await page.locator('#quickbtn').tap();
    const paused = await state();
    assert.notEqual(paused.match, pre.match);
    assert.ok(['break','done'].includes(JSON.parse(paused.match).phase));
    await page.reload();
    await page.getByRole('button',{name:/继续游戏/}).tap();
    const resumed = await state();
    assert.deepEqual(resumed,paused);
    if (variant==='candidate') {
      assert.ok(pre.id);
      assert.equal(paused.id,pre.id);
      assert.equal((await frame()).rally,null);
    }
    assert.deepEqual(errors,[]);
    delete pre.id; delete paused.id; delete resumed.id;
    results[variant] = { pre, paused, resumed };
  }
  const slot = (value, version) => {
    if (value===null) return null;
    const state=JSON.parse(unpack250(value));
    assert.equal(state.version,version);
    delete state.version;
    return state;
  };
  const comparable = (rows,version) => Object.fromEntries(Object.entries(rows).map(([key,row])=>[key,
    {...row,saved:slot(row.saved,version),recovery:slot(row.recovery,version)}]));
  assert.deepEqual(comparable(results.candidate,releaseVersion),comparable(results.baseline,referenceVersion));
  // Full career snapshots are asserted above. Record relevant fields and slot
  // digests to keep the evidence compact.
  const concise = ({ match,careerSeed,saved,recovery }) => {
    const { score,sets,phase,flip,seed,rallies } = JSON.parse(match);
    const digest = text => text ? createHash('sha256').update(text).digest('hex') : null;
    return { score,sets,phase,flip,seed,rallies,careerSeed,primary:digest(saved),recovery:digest(recovery) };
  };
  await writeFile(new URL('orientation-reload.json',evidence), JSON.stringify({
    browser:browser.version(), seed:315085, browserViewportOnly:true, ...Object.fromEntries(
      Object.entries(results).map(([variant, rows]) => [variant,Object.fromEntries(
        Object.entries(rows).map(([key,state]) => [key,concise(state)]))])
    )
  },null,2)+'\n');
});
