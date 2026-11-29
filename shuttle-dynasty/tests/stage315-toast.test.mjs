import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from './browser-driver.mjs';
import { startPreview } from '../tools/preview.mjs';

const project = new URL('../', import.meta.url);
const evidence = new URL('.artifacts/stage315/toast/', project);
const baseline = execFileSync('git', ['show', 'a1797c1:shuttle-dynasty/index.html'], {
  cwd:fileURLToPath(project), maxBuffer:4e6
});
let browser, server;
before(async () => {
  await mkdir(evidence, { recursive:true });
  server = await startPreview();
  browser = await launchBrowser();
});
after(async () => { await browser?.close(); await server?.close(); });

async function inspect(t, variant, name, width, height, touch) {
  const context = await browser.newContext({ viewport:{width,height}, isMobile:touch, hasTouch:touch,
    deviceScaleFactor:1, serviceWorkers:'block' });
  t.after(() => context.close());
  if (variant === 'baseline') {
    await context.route(server.url, route => route.fulfill({ contentType:'text/html; charset=utf-8', body:baseline }));
  }
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(server.url);
  const button = name => page.getByRole('button', { name, exact:typeof name==='string' }).filter({visible:true}).first();
  const click = locator => touch ? locator.tap() : locator.click();
  await click(button('开始新游戏'));
  await page.locator('#pname').fill('横屏审查');
  await page.locator('#founderCountry240').selectOption('MAS');
  await click(button('开始羽球生涯'));
  await page.evaluate(() => setAudio231('muted', true));
  await click(button('赛事'));
  await click(button('报名赛事'));
  for (let i=0; i<3; i++) await click(button(/推进本周/));
  await click(button(/进入下一场/));
  await click(button('开始比赛'));
  const noticeFromFlow = await page.locator('#toast').textContent();
  // Rearm the notification emitted by the real flow to hold its full three-second
  // window for snapshots and hit testing on slower hosts.
  assert.match(noticeFromFlow, /赛事已开始|训练完成/);
  await page.evaluate(message => notify(message), noticeFromFlow);
  const result = await page.evaluate(() => {
    const toast = document.querySelector('#toast');
    const box = node => node.getBoundingClientRect().toJSON();
    const target = query => {
      const item = document.querySelector(query);
      const rect = box(item);
      const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      const b = box(toast);
      const intersection = Math.max(0,Math.min(rect.right,b.right)-Math.max(rect.left,b.left)) *
        Math.max(0,Math.min(rect.bottom,b.bottom)-Math.max(rect.top,b.top));
      return { rect, intersection, receivesPointer:item.contains(hit) };
    };
    return { box:box(toast), pointerEvents:getComputedStyle(toast).pointerEvents,
      message:toast.textContent, role:toast.getAttribute('role'),
      viewport:[innerWidth,innerHeight], coarse:matchMedia('(pointer:coarse)').matches,
      targets:Object.fromEntries(['tactics','stats','log'].map(k => [k,target('[data-u275-match="'+k+'"]')])) };
  });
  await page.screenshot({ path:fileURLToPath(new URL(name+'-'+variant+'.png',evidence)), animations:'disabled' });
  if (variant === 'candidate') {
    const { x, y, width, height } = result.targets.log.rect;
    if (touch) await page.touchscreen.tap(x + width/2, y + height/2);
    else await page.mouse.click(x + width/2, y + height/2);
    assert.equal(await page.evaluate(() => UI271.overlay?.title), '逐分战况');
    assert.equal(await page.locator('#toast').isVisible(), true);
  }
  assert.deepEqual(errors,[]);
  return result;
}

for (const [name,width,height,touch] of [['desktop',1440,900,false],['portrait',390,844,true],['landscape',844,390,true]]) {
  test('V3.1.5A toast and match panel · ' + name, async t => {
    const old = await inspect(t,'baseline',name,width,height,touch);
    const candidate = await inspect(t,'candidate',name,width,height,touch);
    assert.equal(candidate.role,'status');
    assert.equal(candidate.coarse,touch);
    assert.equal(candidate.message,old.message);
    if (name === 'landscape') {
      assert.ok(old.targets.log.intersection > 0, 'baseline visible overlap was reproduced');
      assert.equal(candidate.pointerEvents,'none');
      assert.ok(Object.values(candidate.targets).every(x => x.intersection === 0 && x.receivesPointer));
    } else {
      assert.equal(candidate.pointerEvents,old.pointerEvents);
      assert.ok(Math.abs(candidate.box.x-old.box.x)<2 && Math.abs(candidate.box.y-old.box.y)<7);
    }
    await writeFile(new URL(name+'.json',evidence),JSON.stringify({browser:browser.version(), name, old, candidate},null,2)+'\n');
  });
}
