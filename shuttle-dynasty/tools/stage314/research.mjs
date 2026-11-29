import assert from 'node:assert/strict';
import http from 'node:http';
import { cpus, platform, release } from 'node:os';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { launchBrowser } from '../../tests/browser-driver.mjs';
import { pack250, utf8Encode250 } from '../../src/sdz250.js';

const output = new URL('../../.artifacts/stage314/research/', import.meta.url);
const fixture = new URL('../../tests/fixtures/stage311/v2.9-team-live.json.gz', import.meta.url);
const codec = utf8Encode250.toString() + '\n' + pack250.toString();
const raw = gunzipSync(await readFile(fixture)).toString('utf8');
const key = 'shuttle-research-only';
const lock = key + ':writer';

// A disposable origin on an ephemeral port serves only the experiment.
const server = http.createServer((_request, response) => {
  response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  response.end('<!doctype html><title>V3.1.4B storage research</title>');
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = 'http://127.0.0.1:' + server.address().port + '/';
let browser;

async function pageAt(context) {
  const page = await context.newPage();
  await page.goto(url);
  return page;
}

async function coordination(context, a, b) {
  const get = (page) => page.evaluate(k => localStorage.getItem(k), key);
  const set = (page, value) => page.evaluate(([k, v]) => localStorage.setItem(k, v), [key, value]);
  await set(a, 'base');
  // Force the read/read/write/write ordering. It demonstrates the composition
  // gap and does not estimate how often current synchronous saves race.
  const baseline = [await get(a), await get(b)];
  assert.deepEqual(baseline, ['base', 'base']);
  await set(a, 'A');
  await set(b, 'B');
  const afterSplitCompare = await get(a);
  assert.equal(afterSplitCompare, 'B');

  await set(a, 'base');
  await a.evaluate(({ key, lock }) => new Promise(resolve => {
    window.writer = navigator.locks.request(lock, async () => {
      await new Promise(release => { window.releaseLock = release; resolve(); });
      if (localStorage.getItem(key) !== 'base') return 'conflict';
      localStorage.setItem(key, 'A locked');
      return 'committed';
    });
  }), { key, lock });
  await b.evaluate(({ key, lock }) => {
    window.writer = navigator.locks.request(lock, { signal: AbortSignal.timeout(5000) }, () => {
      if (localStorage.getItem(key) !== 'base') return 'conflict';
      localStorage.setItem(key, 'B locked');
      return 'committed';
    }).catch(error => error.name);
  }, { key, lock });
  await b.waitForFunction(name => navigator.locks.query().then(state =>
    state.pending.some(entry => entry.name === name)), lock);
  await a.evaluate(() => window.releaseLock());
  const serialized = [await a.evaluate(() => window.writer), await b.evaluate(() => window.writer), await get(a)];
  assert.deepEqual(serialized, ['committed', 'conflict', 'A locked']);

  await a.evaluate(lock => new Promise(resolve => {
    window.writer = navigator.locks.request(lock, () => new Promise(release => {
      window.releaseLock = release;
      resolve();
    }));
  }), lock);
  const uncoordinated = await b.evaluate(({ key, lock }) => {
    localStorage.setItem(key, 'legacy bypass');
    return navigator.locks.query().then(state => ({
      disk: localStorage.getItem(key),
      cooperatingWriterStillHoldsLock: state.held.some(entry => entry.name === lock),
    }));
  }, { key, lock });
  assert.deepEqual(uncoordinated, { disk: 'legacy bypass', cooperatingWriterStillHoldsLock: true });
  await b.evaluate(lock => {
    window.writer = navigator.locks.request(lock, { signal: AbortSignal.timeout(5000) }, () => 'lock acquired after close')
      .catch(error => error.name);
  }, lock);
  await b.waitForFunction(name => navigator.locks.query().then(state =>
    state.pending.some(entry => entry.name === name)), lock);
  await a.close();
  const afterOwnerClose = await b.evaluate(() => window.writer);
  assert.equal(afterOwnerClose, 'lock acquired after close');

  const c = await pageAt(context);
  const listen = page => page.evaluate(() => {
    window.journal = [];
    window.channel = new BroadcastChannel('shuttle-research-only');
    window.channel.onmessage = event => window.journal.push(event.data);
  });
  await listen(b);
  await listen(c);
  const notify = (page, revision) => page.evaluate(revision => window.channel.postMessage({ revision }), revision);
  const received = page => page.evaluate(() => window.journal.map(message => message.revision));
  await notify(b, 1);
  await c.waitForFunction(() => window.journal.length === 1);
  const late = await pageAt(context);
  await listen(late);
  await notify(b, 2);
  await late.waitForFunction(() => window.journal.length >= 1);
  const channel = { existing: await received(c), late: await received(late), publisher: await received(b) };
  assert.deepEqual(channel, { existing: [1, 2], late: [2], publisher: [] });
  return { unguarded: { baseline, disk: afterSplitCompare }, serialized, uncoordinated, afterOwnerClose, channel };
}

async function measurePacking(page) {
  await page.addScriptTag({ content: codec });
  return page.evaluate(async ({ raw, codec }) => {
    const workerSource = codec + `
      onmessage = ({ data: { seq, raw, delay = 0, fail = false } }) => {
        const start = performance.now();
        if (fail) return postMessage({ seq, error: 'injected worker failure' });
        const packed = pack250(raw, utf8Encode250(raw));
        const codecMs = performance.now() - start;
        setTimeout(() => postMessage({ seq, packed, codecMs }), delay);
      };
    `;
    const blobUrl = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }));
    const worker = new Worker(blobUrl);
    const pending = new Map();
    const arrival = [];
    worker.onmessage = ({ data }) => {
      arrival.push(data.seq);
      pending.get(data.seq)?.(data);
      pending.delete(data.seq);
    };
    function submit(message) {
      return new Promise(resolve => {
        pending.set(message.seq, resolve);
        worker.postMessage(message);
      });
    }
    try {
      const fixture = JSON.parse(raw);
      const expected = [0, 1].map(revision => {
        fixture.researchRevision = revision;
        const snapshot = JSON.stringify(fixture);
        return pack250(snapshot, utf8Encode250(snapshot));
      });
      if (expected[0] === expected[1]) throw Error('Storage requires two distinct payloads');
      await submit({ seq: 0, raw });
      const samples = [];
      for (let cycle = 1; cycle <= 6; cycle++) {
        for (const mode of cycle % 2 ? ['sync', 'worker'] : ['worker', 'sync']) {
          const revision = samples.length % 2;
          fixture.researchRevision = revision;
          const start = performance.now();
          const snapshot = JSON.stringify(fixture);
          const serializeMs = performance.now() - start;
          let packed, codecMs, dispatchMs = 0;
          if (mode === 'sync') {
            const codecStart = performance.now();
            packed = pack250(snapshot, utf8Encode250(snapshot));
            codecMs = performance.now() - codecStart;
          } else {
            const dispatch = performance.now();
            const done = submit({ seq: cycle, raw: snapshot });
            dispatchMs = performance.now() - dispatch;
            ({ packed, codecMs } = await done);
          }
          const storage = performance.now();
          localStorage.setItem('shuttle-research-packed-only', packed);
          const storageMs = performance.now() - storage;
          if (packed !== expected[revision]) throw Error('Packed result differs from main-thread codec');
          samples.push({ mode, revision, serializeMs, codecMs, dispatchMs, storageMs, elapsedMs: performance.now() - start });
        }
      }
      arrival.length = 0;
      let revision = 0;
      const applied = [];
      const discarded = [];
      const commit = result => {
        if (result.error) return;
        if (result.seq < revision) { discarded.push(result.seq); return; }
        revision = result.seq;
        applied.push(revision);
        localStorage.setItem('shuttle-research-sequence-only', String(revision));
      };
      await Promise.all([
        submit({ seq: 10, raw, delay: 500 }).then(commit),
        submit({ seq: 11, raw }).then(commit),
      ]);
      const arrivedOutOfOrder = [...arrival];
      const failure = await submit({ seq: 12, fail: true });
      commit(failure);
      const durableAfterFailure = localStorage.getItem('shuttle-research-sequence-only');
      commit(await submit({ seq: 12, raw }));
      return { rawUnits: raw.length, packedUnits: expected.map(packed => packed.length), samples, arrivedOutOfOrder,
        applied, discarded, failure, durableAfterFailure, durableAfterRetry: localStorage.getItem('shuttle-research-sequence-only') };
    } finally {
      worker.terminate();
      URL.revokeObjectURL(blobUrl);
    }
  }, { raw, codec });
}

async function closeWithPendingWorker(context, witness) {
  await witness.evaluate(() => localStorage.setItem('shuttle-research-close-only', 'last stored'));
  const sender = await pageAt(context);
  const acknowledged = await sender.evaluate(() => new Promise(resolve => {
    const source = `onmessage = () => {
      postMessage('pending');
      setTimeout(() => postMessage('finished'), 500);
    };`;
    const blobUrl = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    const worker = new Worker(blobUrl);
    worker.onmessage = ({ data }) => {
      if (data === 'pending') resolve(data);
      else localStorage.setItem('shuttle-research-close-only', 'new snapshot');
    };
    worker.postMessage(null);
  }));
  await sender.close();
  const disk = await witness.evaluate(() => new Promise(resolve => {
    setTimeout(() => resolve(localStorage.getItem('shuttle-research-close-only')), 550);
  }));
  assert.equal(acknowledged, 'pending');
  assert.equal(disk, 'last stored');
  return { acknowledged, disk };
}

try {
  await mkdir(output, { recursive: true });
  browser = await launchBrowser();
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const a = await pageAt(context);
  const b = await pageAt(context);
  const synced = await coordination(context, a, b);
  const performance = await measurePacking(b);
  const pendingWorkerClose = await closeWithPendingWorker(context, b);
  assert.deepEqual(performance.arrivedOutOfOrder, [11, 10]);
  assert.deepEqual(performance.applied, [11, 12]);
  assert.deepEqual(performance.discarded, [10]);
  assert.equal(performance.durableAfterFailure, '11');
  assert.equal(performance.durableAfterRetry, '12');
  const result = {
    browser: browser.version(), platform: platform(), release: release(), cpu: cpus()[0]?.model,
    fixture: 'tests/fixtures/stage311/v2.9-team-live.json.gz', coordination: synced, performance, pendingWorkerClose
  };
  await writeFile(new URL('raw.json', output), JSON.stringify(result, null, 2) + '\n');
  console.log('Chrome ' + result.browser + ' storage coordination and worker ordering passed');
  for (const mode of ['sync', 'worker']) {
    const rows = performance.samples.filter(sample => sample.mode === mode);
    const timings = {};
    for (const field of ['serializeMs', 'codecMs', 'dispatchMs', 'storageMs', 'elapsedMs']) {
      const values = rows.map(sample => sample[field]).sort((a, b) => a - b);
      timings[field] = (values[2] + values[3]) / 2;
    }
    console.log(JSON.stringify({ mode, median: timings }));
  }
} finally {
  await browser?.close();
  await new Promise(resolve => {
    server.close(resolve);
    server.closeAllConnections();
  });
}
