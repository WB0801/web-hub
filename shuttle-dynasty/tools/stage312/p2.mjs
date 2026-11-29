// The only runtime dependency is the game's existing utf8Encode250.
export function packP2312(raw, bytes = undefined) {
  if (raw.length < 100000) return raw;
  bytes ??= utf8Encode250(raw);

  const firstCode = 257;
  const resetCode = 256;
  const codeLimit = 32760;
  const slotCount = 65536;
  const slotMask = slotCount - 1;
  const keys = new Uint32Array(slotCount);
  const codes = new Uint16Array(slotCount);
  let next = firstCode;
  let current = -1;
  let part = [];
  const chunks = [];

  function emit(code) {
    part.push(code + 32);
    if (part.length === 8192) {
      chunks.push(String.fromCharCode(...part));
      part = [];
    }
  }

  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i];
    if (current < 0) {
      current = byte;
      continue;
    }
    // Add one because zero marks an empty slot. The table stays below half full.
    const key = (current << 8) + byte + 1;
    let slot = Math.imul(key, 0x9e3779b1) >>> 16;
    while (keys[slot] !== 0 && keys[slot] !== key) slot = (slot + 1) & slotMask;
    if (keys[slot] === key) {
      current = codes[slot];
      continue;
    }

    emit(current);
    if (next < codeLimit) {
      keys[slot] = key;
      codes[slot] = next++;
    } else {
      // Only keys need clearing. Codes cannot be read through an empty slot.
      emit(resetCode);
      keys.fill(0);
      next = firstCode;
    }
    current = byte;
  }
  if (current >= 0) emit(current);
  const packed = "SDZ250:" + chunks.join("") + String.fromCharCode(...part);
  return packed.length < raw.length ? packed : raw;
}

// Map comparison changes only the byte traversal. It is not the P2 candidate.
export function packIndexedMap312(raw, bytes = undefined) {
  if (raw.length < 100000) return raw;
  bytes ??= utf8Encode250(raw);
  const dict = new Map();
  let next = 257;
  let current = -1;
  let part = [];
  const chunks = [];

  function emit(code) {
    part.push(code + 32);
    if (part.length === 8192) {
      chunks.push(String.fromCharCode(...part));
      part = [];
    }
  }

  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i];
    if (current < 0) {
      current = byte;
      continue;
    }
    const key = current * 256 + byte;
    const known = dict.get(key);
    if (known !== undefined) {
      current = known;
      continue;
    }

    emit(current);
    if (next < 32760) dict.set(key, next++);
    else {
      emit(256);
      dict.clear();
      next = 257;
    }
    current = byte;
  }
  if (current >= 0) emit(current);
  const packed = "SDZ250:" + chunks.join("") + String.fromCharCode(...part);
  return packed.length < raw.length ? packed : raw;
}
