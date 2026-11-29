// Installed in a disposable browser page after loading the authentic game.
export function installPlaybackProbe({ render = false } = {}) {
  const longTasks = [];
  const frames = [];
  const saves = [];
  const writes = [];
  const baselineChecks = [];
  const courtFrames = [];
  let previousFrame = null;
  let active = false;

  if (render) {
    let currentCourt = null;
    function timed(work, field, owner, args) {
      if (!currentCourt) return work.apply(owner, args);
      const start = performance.now();
      try { return work.apply(owner, args); }
      finally { currentCourt[field] = performance.now() - start; }
    }
    if (typeof readCourtFrame315 === 'function') {
      const extract = readCourtFrame315, paint = paintCourtFrame315;
      readCourtFrame315 = function(...args) { return timed(extract, 'extractMs', this, args); };
      paintCourtFrame315 = function(...args) { return timed(paint, 'paintMs', this, args); };
    } else {
      const extract = sampleVisual;
      sampleVisual = function(...args) { return timed(extract, 'extractMs', this, args); };
    }
    const draw = drawCourt;
    drawCourt = function(...args) {
      if (!active) return draw.apply(this, args);
      const start = performance.now();
      currentCourt = { atMs:start, phase:S?.match?.phase, rally:S?.match?.rallies };
      try { return draw.apply(this, args); }
      finally {
        const row = currentCourt;
        currentCourt = null;
        if (row.extractMs !== undefined) {
          row.totalMs = performance.now() - start;
          row.drawAndBridgeMs = Math.max(0, row.totalMs - row.extractMs);
          courtFrames.push(row);
        }
      }
    };
  }

  if (typeof checkSaveBaseline314 === 'function') {
    const check = checkSaveBaseline314;
    checkSaveBaseline314 = function() {
      if (!active) return check();
      const start = performance.now();
      try { return check(); }
      finally { baselineChecks.push(performance.now() - start); }
    };
  }

  const observer = new PerformanceObserver(list => {
    for (const entry of list.getEntries()) {
      longTasks.push({ startMs: entry.startTime, durationMs: entry.duration });
    }
  });
  observer.observe({ type: 'longtask' });
  function observeFrame(now) {
    if (previousFrame !== null) frames.push({ atMs: now, gapMs: now - previousFrame });
    previousFrame = now;
    requestAnimationFrame(observeFrame);
  }
  requestAnimationFrame(observeFrame);

  function matchPosition() {
    const match = S?.match;
    return match ? {
      score: match.score.slice(), sets: match.sets.slice(), phase: match.phase,
      rallies: match.rallies, seed: match.seed, server: match.server, set: match.set,
    } : null;
  }

  const baseWrite = Storage.prototype.setItem;
  Storage.prototype.setItem = function(key, value) {
    const kind = key === KEY ? 'primary' : key === BACKUP19 ? 'recovery' : null;
    if (this !== localStorage || !active || !kind) return baseWrite.call(this, key, value);
    const atMs = performance.now();
    let success = false;
    try {
      const result = baseWrite.call(this, key, value);
      success = true;
      return result;
    } finally {
      writes.push({ kind, atMs, durationMs: performance.now() - atMs, success });
    }
  };

  const baseSave = save;
  save = function(...args) {
    if (!active) return baseSave.apply(this, args);
    const atMs = performance.now();
    const match = matchPosition();
    try {
      return baseSave.apply(this, args);
    } finally {
      saves.push({ atMs, durationMs: performance.now() - atMs, match, week: S?.week, failed: saveError });
    }
  };

  async function sha256(value) {
    if (value === null) return null;
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
    return Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, '0')).join('');
  }
  async function storage(key) {
    const value = localStorage.getItem(key);
    return { hash: await sha256(value), units: value?.length ?? 0, week: value ? JSON.parse(unpack250(value)).week : null };
  }

  window.playback312 = {
    async snapshot() {
      const club = S?.club;
      const ledger = club?.business16;
      return {
        version: VERSION,
        week: S.week,
        seed: S.seed,
        created: S.created,
        cash: S.cash,
        trophies: S.trophies,
        match: matchPosition(),
        matchHash: await sha256(S.match ? JSON.stringify(S.match) : null),
        queueHash: await sha256(club ? JSON.stringify(cp14().queue) : null),
        queueCount: club ? cp14().queue.length : null,
        ledgerHash: await sha256(ledger ? JSON.stringify(ledger) : null),
        ledgerRows: ledger?.records?.length ?? 0,
        ledgerBalance: ledger?.records?.at(-1)?.balance ?? ledger?.opening ?? null,
        aiTeams: club ? cp14().teams.length : null,
        stateHash: await sha256(JSON.stringify(S)),
        primary: await storage(KEY),
        recovery: await storage(BACKUP19),
        saveBytes: lastSaveBytes19,
        recoveryWeek: backupWeek19,
        recoveryLimited: backupLimited276,
        saveError,
      };
    },

    async run({ action, speed, points }) {
      // Measure work scheduled in a browser task or animation callback so
      // PerformanceObserver can report long tasks on the same clock.
      const timed = await new Promise((resolve, reject) => {
        setTimeout(() => {
          const beginMs = performance.now();
          active = true;
          function finish() {
            const endMs = performance.now();
            active = false;
            resolve({ beginMs, endMs });
          }
          try {
            if (action === 'play') {
              const target = S.match.rallies + points;
              const baseCommit = commitRally;
              const watchdog = setTimeout(() => {
                commitRally = baseCommit;
                stopRun();
                reject(new Error('Timed out before the target score'));
              }, 120000);
              commitRally = function(...args) {
                baseCommit.apply(this, args);
                if (S.match.rallies < target && S.match.phase === 'live') return;
                commitRally = baseCommit;
                clearTimeout(watchdog);
                stopRun();
                if (S.match.rallies !== target) {
                  reject(new Error('Reached an interval before the target score'));
                  return;
                }
                finish();
              };
              setSpeed(speed);
              resumeMatch();
              if (run.playing) return;
              clearTimeout(watchdog);
              commitRally = baseCommit;
              throw new Error('The match did not enter live playback');
            }
            if (action === 'skip') skipInterval();
            else if (action === 'week') advanceWeek();
            else if (action === 'found' && !found240()) throw new Error('Foundation failed');
            finish();
          } catch (error) { reject(error); }
        }, 0);
      });

      // Include the first frame gap across the end of the action and allow
      // the observer to deliver tasks whose callback ended after finish().
      await new Promise(resolve => setTimeout(resolve, 150));
      const { beginMs, endMs } = timed;
      return {
        ...timed, durationMs: endMs - beginMs,
        saves: saves.slice(), writes: writes.slice(), baselineChecks: baselineChecks.slice(),
        ...(render ? { courtFrames: courtFrames.slice() } : {}),
        longTasks: longTasks.filter(task => task.startMs < endMs && task.startMs + task.durationMs > beginMs),
        frames: frames.filter(frame => frame.atMs > beginMs && frame.atMs - frame.gapMs < endMs),
      };
    },
  };
}
