import { mkdir, writeFile } from 'node:fs/promises';
import { cpus, platform, release, totalmem } from 'node:os';
import { createHash } from 'node:crypto';
import { launchBrowser } from '../../tests/browser-driver.mjs';
import { baselineCodec312, loadCorpus312 } from './corpus.mjs';
import { packP1312, prepareP1312 } from './p1.mjs';
import { packIndexedMap312, packP2312 } from './p2.mjs';

const mode = process.argv.includes('--smoke') ? 'smoke' : 'full';
const rounds = mode === 'smoke' ? 4 : 20;
const warmups = mode === 'smoke' ? 1 : 3;
const out = new URL('../../.artifacts/stage312/microbench/', import.meta.url);
const cases = (await loadCorpus312())
  .filter(sample => (mode === 'smoke' ? [
    'dictionary-boundary', 'long-career'
  ] : [
    'empty', 'threshold-at', 'zh', 'multilingual', 'emoji', 'entropy-raw', 'dictionary-boundary',
    'dictionary-resets', 'pressure-12m', 'v2.5-compressed', 'v2.9-team-live', 'cross-season-after',
    'long-career'
  ]).includes(sample.id));

function typedOutputVariant() {
  return packP2312.toString()
    .replace('function packP2312', 'function packTypedOutput312')
    .replace('let part = [];', 'const part = new Uint16Array(8192);\n  let used = 0;')
    .replace('part.push(code + 32);', 'part[used++] = code + 32;')
    .replace('if (part.length === 8192)', 'if (used === part.length)')
    .replace('part = [];', 'used = 0;')
    .replace('chunks.join("") + String.fromCharCode(...part)',
      'chunks.join("") + String.fromCharCode(...part.subarray(0, used))');
}

// One prepare function per scheme, all receiving the same already-serialized input.
const implementations = `
${baselineCodec312}
${packP1312}
${prepareP1312}
${packP2312}
${packIndexedMap312}
${typedOutputVariant()}
globalThis.bench312 = {
  original: raw => ({ byteLength: utf8Encode250(raw).length, packed: pack250(raw) }),
  p1: raw => prepareP1312(raw, packP1312),
  p2: raw => ({ byteLength: utf8Encode250(raw).length, packed: packP2312(raw) }),
  combined: raw => prepareP1312(raw, packP2312),
  indexedMap: raw => ({ byteLength: utf8Encode250(raw).length, packed: packIndexedMap312(raw) }),
  typedOutput: raw => ({ byteLength: utf8Encode250(raw).length, packed: packTypedOutput312(raw) }),
};
`;

const primaryNames = ['original', 'p1', 'p2', 'combined'];
const researchNames = ['original', 'indexedMap', 'p2', 'typedOutput'];
// Williams design: four consecutive rows balance position and first-order carryover.
const schedule = [[0,1,3,2], [1,2,0,3], [2,3,1,0], [3,0,2,1]];
const gcName = /^(MinorGC|MajorGC)$/;

function traceSamples(events, samples) {
  const marks = new Map();
  const intervals = [];
  const stacks = new Map();
  // Trace event batches can arrive out of order across Chrome processes.
  for (const event of events.sort((a,b) => a.ts - b.ts)) {
    const thread = event.pid + ':' + event.tid;
    if (event.name?.startsWith('stage312/sample/')) marks.set(event.name, { thread, time: event.ts });
    if (event.ph === 'X' && gcName.test(event.name)) {
      intervals.push({ thread, name: event.name, start: event.ts, end: event.ts + event.dur });
    } else if (event.ph === 'B') {
      if (!stacks.has(thread)) stacks.set(thread, []);
      stacks.get(thread).push(event);
    } else if (event.ph === 'E') {
      const start = stacks.get(thread)?.pop();
      if (start && gcName.test(start.name)) {
        intervals.push({ thread, name: start.name, start: start.ts, end: event.ts });
      }
    }
  }
  for (const sample of samples) {
    const mark = 'stage312/sample/' + sample.order;
    const begin = marks.get(mark + '/start');
    const end = marks.get(mark + '/end');
    if (!begin || !end || begin.thread !== end.thread) throw Error('Missing Chrome trace marks: ' + mark);
    sample.gc = intervals.filter(event =>
      event.thread === begin.thread && event.start < end.time && event.end > begin.time)
      .map(event => ({ kind: event.name,
        ms: Math.max(0, Math.min(end.time, event.end) - Math.max(begin.time, event.start)) / 1000 }));
  }
  return { events: events.length, minorMajorGcIntervals: intervals.length };
}

async function measure(browser, sample, variants, count) {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await page.addScriptTag({ content: implementations });
    const sizes = await page.evaluate(({ raw, variants, warmups }) => {
      globalThis.raw312 = raw;
      const baseline = bench312.original(raw);
      for (const name of variants) {
        for (let i = 0; i < warmups; i++) {
          const other = bench312[name](raw);
          if (baseline.packed !== other.packed || baseline.byteLength !== other.byteLength)
            throw new Error(name + ' output differs');
        }
      }
      return { utf16Units: raw.length, utf8Bytes: baseline.byteLength, outputUnits: baseline.packed.length };
    }, { raw: sample.raw, variants, warmups });

    const traceEvents = [];
    cdp.on('Tracing.dataCollected', event => traceEvents.push(...event.value));
    const traceComplete = new Promise(resolve => cdp.once('Tracing.tracingComplete', resolve));
    await cdp.send('Tracing.start', { categories: 'devtools.timeline,v8,blink.user_timing', transferMode: 'ReportEvents' });
    const samples = [];
    for (let round = 0; round < count; round++) {
      for (const [position, variant] of schedule[round % schedule.length].entries()) {
        const name = variants[variant], order = samples.length;
        const heapBefore = await cdp.send('Runtime.getHeapUsage');
        const result = await page.evaluate(({ name, order }) => {
          const mark = 'stage312/sample/' + order;
          performance.mark(mark + '/start');
          const start = performance.now();
          const result = bench312[name](raw312);
          const wallMs = performance.now() - start;
          performance.mark(mark + '/end');
          return { wallMs, outputUnits: result.packed.length, byteLength: result.byteLength };
        }, { name, order });
        if (result.outputUnits !== sizes.outputUnits || result.byteLength !== sizes.utf8Bytes)
          throw new Error('Output size changed for ' + sample.id + '/' + name);
        const heapAfter = await cdp.send('Runtime.getHeapUsage');
        samples.push({ name, order, round, position, ...result, heapBefore, heapAfter });
      }
    }
    await cdp.send('Tracing.end');
    const traceStatus = await traceComplete;
    if (traceStatus.dataLossOccurred) throw Error('Chrome trace buffer lost events');
    const trace = traceSamples(traceEvents, samples);
    const inputSHA256Utf16LE = createHash('sha256').update(sample.raw, 'utf16le').digest('hex');
    return { id: sample.id, group: sample.group, sizes, inputSHA256Utf16LE,
      variants, warmups, rounds: count, trace, samples };
  } finally {
    await context.close();
  }
}

function distribution(values) {
  const sorted = [...values].sort((a,b) => a-b);
  const middle = Math.floor(sorted.length / 2);
  return {
    median: sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2,
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1],
    max: sorted.at(-1)
  };
}

function summarize(row) {
  const maxEndpoint = (samples, field) => {
    const values = samples.flatMap(sample => [sample.heapBefore[field], sample.heapAfter[field]]).filter(Number.isFinite);
    return values.length ? Math.max(...values) : null;
  };
  const endpointDelta = (samples, field) => {
    const deltas = samples.map(sample => sample.heapAfter[field] - sample.heapBefore[field]).filter(Number.isFinite);
    return deltas.length ? distribution(deltas) : null;
  };
  return { id: row.id, sizes: row.sizes, inputSHA256Utf16LE: row.inputSHA256Utf16LE,
    variants: Object.fromEntries(row.variants.map(name => {
      const samples = row.samples.filter(sample => sample.name === name);
      const gcMs = samples.map(sample => sample.gc.reduce((sum,event) => sum + event.ms, 0));
      const noGC = samples.filter(sample => sample.gc.length === 0).map(sample => sample.wallMs);
      return [name, {
        n: samples.length, wallMs: distribution(samples.map(sample => sample.wallMs)),
        gcEvents: samples.reduce((sum,sample) => sum + sample.gc.length, 0),
        samplesWithGC: samples.length - noGC.length, gcMs: distribution(gcMs),
        noGcWallMs: noGC.length ? distribution(noGC) : null,
        maxEndpointUsedHeapBytes: maxEndpoint(samples, 'usedSize'),
        maxEndpointBackingStorageBytes: maxEndpoint(samples, 'backingStorageSize'),
        heapEndpointDeltaBytes: endpointDelta(samples, 'usedSize'),
        backingStorageEndpointDeltaBytes: endpointDelta(samples, 'backingStorageSize'),
      }];
    }))
  };
}

if (!cases.length) throw Error('No benchmark inputs');
const browser = await launchBrowser();
await mkdir(out, { recursive: true });
const raw = {
  mode, browser: browser.version(), node: process.version, startedUtc: new Date().toISOString(),
  dictionaryWorkspaceBytes: { p2: 65536 * 6, typedOutput: 65536 * 6 + 8192 * 2 },
  machine: { platform: platform(), release: release(), cpu: cpus()[0]?.model, logicalCpus: cpus().length, totalMemoryBytes: totalmem() },
  cases: [], research: []
};
const rawFile = new URL(mode + '-raw.json', out);
const persist = () => writeFile(rawFile, JSON.stringify(raw, null, 2));
try {
  for (const sample of cases) {
    const measured = await measure(browser, sample, primaryNames, rounds);
    raw.cases.push(measured);
    await persist();
    console.log(sample.id, JSON.stringify(Object.fromEntries(Object.entries(summarize(measured).variants)
      .map(([name, row]) => [name, row.wallMs.median]))));
  }
  if (mode === 'full') {
    for (const sample of cases.filter(sample => ['long-career', 'dictionary-resets'].includes(sample.id))) {
      const measured = await measure(browser, sample, researchNames, 12);
      raw.research.push(measured);
      await persist();
      console.log('research', sample.id, JSON.stringify(summarize(measured).variants));
    }
  }
  raw.completedUtc = new Date().toISOString();
  await persist();
  const summary = { mode, browser: raw.browser, dictionaryWorkspaceBytes: raw.dictionaryWorkspaceBytes,
    cases: raw.cases.map(summarize), research: raw.research.map(summarize) };
  await writeFile(new URL(mode + '-summary.json', out), JSON.stringify(summary, null, 2));
} finally {
  await browser.close();
}
