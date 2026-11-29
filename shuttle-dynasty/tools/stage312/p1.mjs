// This module is evaluated in the game realm, using its existing UTF-8 encoder.
// Keep the original Map algorithm so P1 isolates the cost of the second encode.
export function packP1312(raw, bytes = undefined) {
  if (raw.length < 100000) return raw;
  bytes ??= utf8Encode250(raw);
  const dict = new Map();
  const chunks = [];
  let next = 257;
  let current = -1;
  let part = [];
  function put(code) {
    part.push(code + 32);
    if (part.length === 8192) {
      chunks.push(String.fromCharCode(...part));
      part = [];
    }
  }
  for (const byte of bytes) {
    if (current < 0) {
      current = byte;
      continue;
    }
    const key = current * 256 + byte;
    const value = dict.get(key);
    if (value !== undefined) {
      current = value;
      continue;
    }
    put(current);
    if (next < 32760) dict.set(key, next++);
    else {
      put(256);
      dict.clear();
      next = 257;
    }
    current = byte;
  }
  if (current >= 0) put(current);
  const packed = 'SDZ250:' + chunks.join('') + String.fromCharCode(...part);
  return packed.length < raw.length ? packed : raw;
}

export function prepareP1312(raw, pack = packP1312) {
  const bytes = utf8Encode250(raw);
  return { packed: pack(raw, bytes), byteLength: bytes.length };
}
