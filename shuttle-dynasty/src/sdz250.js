function utf8Encode250(raw){if(typeof TextEncoder!=="undefined")return new TextEncoder().encode(raw);let b=[];for(let ch of raw){let c=ch.codePointAt(0);if(c<128)b.push(c);else if(c<2048)b.push(192|(c>>6),128|(c&63));else if(c<65536)b.push(224|(c>>12),128|((c>>6)&63),128|(c&63));else b.push(240|(c>>18),128|((c>>12)&63),128|((c>>6)&63),128|(c&63))}return Uint8Array.from(b)}
function utf8Decode250(bytes){if(typeof TextDecoder!=="undefined")return new TextDecoder("utf-8",{fatal:true}).decode(bytes);let out=[],part=[];for(let i=0;i<bytes.length;){let x=bytes[i++],c=x;if(x>=240)c=((x&7)<<18)|((bytes[i++]&63)<<12)|((bytes[i++]&63)<<6)|(bytes[i++]&63);else if(x>=224)c=((x&15)<<12)|((bytes[i++]&63)<<6)|(bytes[i++]&63);else if(x>=192)c=((x&31)<<6)|(bytes[i++]&63);part.push(String.fromCodePoint(c));if(part.length>=4096){out.push(part.join(""));part=[]}}return out.join("")+part.join("")}
function pack250(raw, bytes = undefined) {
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
function unpack250(raw){if(!raw?.startsWith("SDZ250:"))return raw;let max=32760,pre=new Int32Array(max),suf=new Uint8Array(max),stack=new Uint8Array(max+1),next=257,prev=-1,out=new Uint8Array(Math.max(1024,raw.length*3)),len=0;function emit(b){if(len>=30000000)throw Error("compressed save too large");if(len===out.length){let a=new Uint8Array(Math.min(30000000,out.length*2));a.set(out);out=a}out[len++]=b}for(let i=7;i<raw.length;i++){let code=raw.charCodeAt(i)-32;if(code===256){next=257;prev=-1;continue}if(code<0||code>=max||code>next||code===next&&prev<0||prev<0&&code>=256)throw Error("invalid compressed save");let special=code===next,k=special?prev:code,n=0;while(k>=257){if(k>=next||n>=max)throw Error("invalid compressed dictionary");stack[n++]=suf[k];k=pre[k]}if(k<0||k>255)throw Error("invalid byte");let first=k;stack[n++]=first;while(n)emit(stack[--n]);if(special)emit(first);if(prev>=0&&next<max){pre[next]=prev;suf[next]=first;next++}prev=code}return utf8Decode250(out.subarray(0,len))}
export { utf8Encode250, utf8Decode250, pack250, unpack250 };
