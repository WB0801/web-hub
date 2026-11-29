import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { launchBrowser } from './browser-driver.mjs';
import { startPreview } from '../tools/preview.mjs';
import { baselineCodec312, loadCorpus312 } from '../tools/stage312/corpus.mjs';

let browser, preview, corpus;
before(async () => {
  preview = await startPreview();
  browser = await launchBrowser();
  corpus = await loadCorpus312();
});
after(async () => {
  await browser?.close();
  await preview?.close();
});

async function openPage(t) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  t.after(() => context.close());
  const page = await context.newPage();
  await page.goto(preview.url);
  return page;
}

async function careerPage(t) {
  const page = await openPage(t);
  await page.evaluate(() => SDTest.createGame({
    name: '压缩测试', age: 19, hand: '右手', gender: '女', style: 'control',
  }, 312));
  return page;
}

test('pack250 matches the frozen V3.1.1 bytes and round-trips all 23 inputs in Chrome', async t => {
  const page = await openPage(t);
  await page.evaluate(source => {
    window.oracle312 = new Function(source + '\nreturn {pack250, unpack250};')();
  }, baselineCodec312);
  const stats = new Map();
  for (const {id, raw} of corpus) {
    const row = await page.evaluate(raw => {
      const expected = window.oracle312.pack250(raw);
      const packed = pack250(raw);
      const compressed = packed.startsWith('SDZ250:');
      const actualBytes = new TextEncoder().encode(packed);
      const expectedBytes = new TextEncoder().encode(expected);
      let resets = 0;
      let maxCode = -1;
      if (compressed) for (let i = 7; i < packed.length; i++) {
        const code = packed.charCodeAt(i) - 32;
        if (code === 256) resets++;
        maxCode = Math.max(maxCode, code);
      }
      return {
        compressed, resets, maxCode, codes: compressed ? packed.length - 7 : null,
        tail: compressed ? [...packed.slice(-3)].map(ch => ch.charCodeAt(0) - 32) : null,
        stringsMatch: packed === expected,
        bytesMatch: actualBytes.length === expectedBytes.length
          && actualBytes.every((byte, i) => byte === expectedBytes[i]),
        roundTrip: unpack250(packed) === raw && window.oracle312.unpack250(packed) === raw,
      };
    }, raw);
    stats.set(id, row);
    assert.equal(row.stringsMatch, true, id + ' wire string');
    assert.equal(row.bytesMatch, true, id + ' UTF-8 bytes');
    assert.equal(row.roundTrip, true, id + ' round trip with current and old decoders');
  }
  assert.equal(stats.size, 23);
  for (const id of ['empty', 'threshold-below', 'entropy-raw']) {
    assert.equal(stats.get(id).compressed, false, id);
  }
  for (const id of ['threshold-at', 'threshold-above', 'repeated', 'zh', 'multilingual', 'emoji']) {
    assert.equal(stats.get(id).compressed, true, id);
  }
  for (const count of [8191, 8192, 8193]) {
    assert.equal(stats.get('output-block-' + count).codes, count);
  }
  const capacity = stats.get('dictionary-capacity');
  const reset = stats.get('dictionary-boundary');
  assert.equal(capacity.maxCode, 32759);
  assert.equal(capacity.resets, 0);
  assert.equal(capacity.tail.at(-1), 32759);
  assert.deepEqual(reset.tail, [32759, 256, 33]);
  assert.equal(reset.resets, 1);
  assert.ok(stats.get('dictionary-resets').resets > 1);
  assert.ok(stats.get('pressure-12m').resets > 100);
  t.diagnostic(JSON.stringify(Object.fromEntries(stats)));
});

test('pack250 keeps the small-input bypass, one-argument contract and fallback encoding', async t => {
  const page = await openPage(t);
  const result = await page.evaluate(source => {
    const NativeEncoder = TextEncoder;
    const NativeDecoder = TextDecoder;
    let calls = 0;
    window.TextEncoder = class extends NativeEncoder {
      encode(raw) { calls++; return super.encode(raw); }
    };
    try {
      const little = pack250('小🏸');
      const callsAfterSmall = calls;
      const raw = 'encode 한국어 é e\u0301 🏸'.repeat(6000);
      if (raw.length < 100000) throw new Error('The fallback fixture must enter compression');
      const bytes = new NativeEncoder().encode(raw);
      const supplied = pack250(raw, bytes);
      const callsAfterSupplied = calls;
      const oneArgument = pack250(raw);
      const callsAfterOne = calls;
      window.TextEncoder = undefined;
      window.TextDecoder = undefined;
      const baseline = new Function(source + '\nreturn {pack250, unpack250};')();
      const fallback = pack250(raw);
      return {
        little, callsAfterSmall, callsAfterSupplied, callsAfterOne,
        equal: supplied === oneArgument && fallback === baseline.pack250(raw),
        decoded: unpack250(fallback) === raw,
        compressed: fallback.startsWith('SDZ250:'),
      };
    } finally {
      window.TextEncoder = NativeEncoder;
      window.TextDecoder = NativeDecoder;
    }
  }, baselineCodec312);
  assert.deepEqual(result, {
    little: '小🏸', callsAfterSmall: 0, callsAfterSupplied: 0, callsAfterOne: 1,
    equal: true, decoded: true, compressed: true,
  });
});

test('save computes exact UTF-8 bytes and encodes the primary JSON once at either size', async t => {
  const page = await careerPage(t);
  const result = await page.evaluate(() => {
    function measure() {
      const encode = TextEncoder.prototype.encode;
      const encoder = new TextEncoder();
      let calls = 0;
      TextEncoder.prototype.encode = function(...args) {
        calls++;
        return encode.apply(this, args);
      };
      try {
        save();
        const raw = JSON.stringify(S);
        const packed = localStorage.getItem(KEY);
        return {
          calls, rawUnits: raw.length, bytes: lastSaveBytes19,
          expected: encode.call(encoder, raw).length, compressed: packed.startsWith('SDZ250:'),
          equal: unpack250(packed) === raw, failed: saveError,
        };
      } finally {
        TextEncoder.prototype.encode = encode;
      }
    }
    const small = measure();
    S.testUtf8312 = '中华羽球🏸 Français Ελληνικά العربية'.repeat(3900);
    const large = measure();
    return { small, large };
  });
  assert.ok(result.small.rawUnits < 100_000);
  assert.ok(result.large.rawUnits >= 100_000);
  for (const row of [result.small, result.large]) {
    assert.equal(row.bytes, row.expected);
    assert.ok(row.bytes > row.rawUnits);
    assert.equal(row.equal, true);
    assert.equal(row.failed, false);
  }
  assert.equal(result.small.compressed, false);
  assert.equal(result.large.compressed, true);
  assert.equal(result.small.calls, 1);
  assert.equal(result.large.calls, 1, 'large save must share its encoded bytes with pack250');
});

test('SDZ250 keeps same-week, busy-week and next safe recovery snapshots distinct', async t => {
  const page = await careerPage(t);
  const match = JSON.parse(corpus.find(row => row.id === 'v1.9-match').raw).match;
  const result = await page.evaluate(match => {
    S.testUtf8312 = '持久化🍀'.repeat(24_000);
    S.week++;
    save();
    function snapshot() {
      const primary = localStorage.getItem(KEY);
      const recovery = localStorage.getItem(BACKUP19);
      const main = JSON.parse(unpack250(primary));
      const safe = JSON.parse(unpack250(recovery));
      return {
        main: [main.week, main.cash, !!main.match],
        safe: [safe.week, safe.cash, !!safe.match],
        packed: primary.startsWith('SDZ250:') && recovery.startsWith('SDZ250:'),
        equal: primary === recovery,
        failed: saveError, limited: backupLimited276, marker: backupWeek19,
      };
    }
    const first = snapshot();
    S.cash += 17;
    save();
    const sameWeek = snapshot();
    S.week++;
    S.match = match;
    save();
    const busyWeek = snapshot();
    S.match = null;
    save();
    return { first, sameWeek, busyWeek, safeWeek: snapshot() };
  }, match);
  const [week, cash] = result.first.main;
  assert.deepEqual(result.first.safe, [week, cash, false]);
  assert.deepEqual(result.sameWeek.main, [week, cash + 17, false]);
  assert.deepEqual(result.sameWeek.safe, result.first.safe);
  assert.deepEqual(result.busyWeek.main, [week + 1, cash + 17, true]);
  assert.deepEqual(result.busyWeek.safe, result.first.safe);
  assert.deepEqual(result.safeWeek.main, [week + 1, cash + 17, false]);
  assert.deepEqual(result.safeWeek.safe, result.safeWeek.main);
  assert.deepEqual(Object.values(result).map(row => row.equal), [true, false, false, true]);
  assert.deepEqual(Object.values(result).map(row => row.marker), [week, week, week, week + 1]);
  assert.ok(Object.values(result).every(row => row.packed && !row.failed && !row.limited));
});

for (const persistent of [false, true]) {
  test(`compressed primary quota error ${persistent ? 'restores recovery after failed retry' : 'drops recovery and retries successfully'}`, async t => {
    const page = await careerPage(t);
    const result = await page.evaluate(persistent => {
      S.testUtf8312 = '配额测试🏸'.repeat(24_000);
      S.week++;
      save();
      const oldKey = localStorage.getItem(KEY);
      const oldBackup = localStorage.getItem(BACKUP19);
      const previousCash = S.cash;
      S.cash += 17;
      const set = Storage.prototype.setItem;
      const remove = Storage.prototype.removeItem;
      const events = [];
      let attempts = 0;
      Storage.prototype.setItem = function(key, value) {
        if (key === KEY) {
          attempts++;
          if (attempts === 1 || persistent) {
            events.push('primary-rejected');
            throw new DOMException('test quota', 'QuotaExceededError');
          }
          events.push('primary-written');
        } else if (key === BACKUP19) {
          events.push('recovery-written');
        }
        return set.call(this, key, value);
      };
      Storage.prototype.removeItem = function(key) {
        if (key === BACKUP19) events.push('recovery-removed');
        return remove.call(this, key);
      };
      try {
        save();
      } finally {
        Storage.prototype.setItem = set;
        Storage.prototype.removeItem = remove;
      }
      const primary = localStorage.getItem(KEY);
      const recovery = localStorage.getItem(BACKUP19);
      return {
        events, previousCash, cash: JSON.parse(unpack250(primary)).cash,
        previousMainKept: primary === oldKey, previousRecoveryKept: recovery === oldBackup,
        compressed: primary.startsWith('SDZ250:') && recovery.startsWith('SDZ250:'),
        equal: primary === recovery, failed: saveError, limited: backupLimited276,
      };
    }, persistent);
    assert.deepEqual(result.events, [
      'primary-rejected', 'recovery-removed',
      persistent ? 'primary-rejected' : 'primary-written', 'recovery-written',
    ]);
    assert.equal(result.previousMainKept, persistent);
    assert.equal(result.previousRecoveryKept, persistent);
    assert.equal(result.compressed, true);
    assert.equal(result.equal, true);
    assert.equal(result.failed, persistent);
    assert.equal(result.limited, false);
    assert.equal(result.cash, result.previousCash + (persistent ? 0 : 17));
    await page.reload();
    assert.equal(await page.evaluate(() => SDTest.getState().cash), result.cash);
  });
}

test('a rejected recovery write leaves compressed primary readable and retries next safe save', async t => {
  const page = await careerPage(t);
  const result = await page.evaluate(() => {
    S.testUtf8312 = '恢复点写满🥎'.repeat(24_000);
    S.week++;
    save();
    const oldBackup = localStorage.getItem(BACKUP19);
    const oldWeek = S.week;
    S.week++;
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key === BACKUP19) throw new DOMException('test quota', 'QuotaExceededError');
      return set.call(this, key, value);
    };
    let rejected;
    try {
      save();
      const primary = localStorage.getItem(KEY);
      rejected = {
        failed: saveError, limited: backupLimited276, marker: backupWeek19,
        originalRecovery: localStorage.getItem(BACKUP19) === oldBackup,
        primaryWeek: JSON.parse(unpack250(primary)).week,
        packed: primary.startsWith('SDZ250:'),
      };
    } finally {
      Storage.prototype.setItem = set;
    }
    save();
    return {
      oldWeek, rejected, retry: {
        equal: localStorage.getItem(KEY) === localStorage.getItem(BACKUP19),
        failed: saveError, limited: backupLimited276, marker: backupWeek19,
      },
    };
  });
  assert.deepEqual(result.rejected, {
    failed: false, limited: true, marker: result.oldWeek, originalRecovery: true,
    primaryWeek: result.oldWeek + 1, packed: true,
  });
  assert.deepEqual(result.retry, {
    equal: true, failed: false, limited: false, marker: result.oldWeek + 1,
  });
});
