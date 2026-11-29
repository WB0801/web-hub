// Installed only in the disposable browser context, after loading the game.
export function installSaveSegments() {
  const saves = [];
  const visuals = [];
  let recordingSave = null;

  function measure(row, name, fn, receiver, args) {
    const start = performance.now();
    try {
      return fn.apply(receiver, args);
    } finally {
      row[name + 'Ms'] += performance.now() - start;
      row[name + 'Calls']++;
    }
  }
  function timeSavePart(name, fn, filter = () => true) {
    return function(...args) {
      if (!recordingSave || !filter.apply(this, args)) return fn.apply(this, args);
      return measure(recordingSave, name, fn, this, args);
    };
  }
  function timeVisual(name, fn) {
    return function(...args) {
      const startMs = performance.now();
      const rallies = S?.match?.rallies ?? null;
      try {
        return fn.apply(this, args);
      } finally {
        visuals.push({ name, rallies, startMs, durationMs: performance.now() - startMs });
      }
    };
  }

  JSON.stringify = timeSavePart('serialize', JSON.stringify, raw => raw === S);
  utf8Encode250 = timeSavePart('encode', utf8Encode250);
  const compress = pack250;
  pack250 = function(...args) {
    const row = recordingSave;
    if (!row) return compress.apply(this, args);
    const encodeBefore = row.encodeMs;
    const callsBefore = row.encodeCalls;
    try {
      return measure(row, 'pack', compress, this, args);
    } finally {
      row.packEncodeMs += row.encodeMs - encodeBefore;
      row.packEncodeCalls += row.encodeCalls - callsBefore;
    }
  };
  const write = Storage.prototype.setItem;
  Storage.prototype.setItem = function(key, value) {
    const row = recordingSave;
    const name = key === KEY ? 'primary' : key === BACKUP19 ? 'recovery' : null;
    if (!row || !name || this !== localStorage) return write.call(this, key, value);
    return measure(row, name, write, this, [key, value]);
  };
  refreshLive = timeVisual('refreshLive', refreshLive);
  drawCourt = timeVisual('drawCourt', drawCourt);

  const saveGame = save;
  save = function(...args) {
    const row = {
      startMs: performance.now(), rallies: S?.match?.rallies ?? null, week: S?.week,
      serializeMs: 0, serializeCalls: 0, encodeMs: 0, encodeCalls: 0,
      packMs: 0, packCalls: 0, packEncodeMs: 0, packEncodeCalls: 0,
      primaryMs: 0, primaryCalls: 0, recoveryMs: 0, recoveryCalls: 0,
    };
    const previous = recordingSave;
    recordingSave = row;
    try {
      return saveGame.apply(this, args);
    } finally {
      row.durationMs = performance.now() - row.startMs;
      row.compressMs = row.packMs - row.packEncodeMs;
      row.unassignedMs = row.durationMs - row.serializeMs - row.encodeMs -
        row.compressMs - row.primaryMs - row.recoveryMs;
      row.utf8Bytes = lastSaveBytes19;
      row.failed = saveError;
      saves.push(row);
      recordingSave = previous;
    }
  };

  window.saveSegments313 = (begin, end) => {
    const within = row => row.startMs >= begin && row.startMs < end;
    return { saves: saves.filter(within), visuals: visuals.filter(within) };
  };
}
