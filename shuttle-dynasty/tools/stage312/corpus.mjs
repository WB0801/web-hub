import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';

// Exact V3.1.1 source from 3da8035, frozen so the review ZIP can run tests without Git history.
export const baselineCodec312 = String.raw`
function utf8Encode250(raw){if(typeof TextEncoder!=="undefined")return new TextEncoder().encode(raw);let b=[];for(let ch of raw){let c=ch.codePointAt(0);if(c<128)b.push(c);else if(c<2048)b.push(192|(c>>6),128|(c&63));else if(c<65536)b.push(224|(c>>12),128|((c>>6)&63),128|(c&63));else b.push(240|(c>>18),128|((c>>12)&63),128|((c>>6)&63),128|(c&63))}return Uint8Array.from(b)}
function utf8Decode250(bytes){if(typeof TextDecoder!=="undefined")return new TextDecoder("utf-8",{fatal:true}).decode(bytes);let out=[],part=[];for(let i=0;i<bytes.length;){let x=bytes[i++],c=x;if(x>=240)c=((x&7)<<18)|((bytes[i++]&63)<<12)|((bytes[i++]&63)<<6)|(bytes[i++]&63);else if(x>=224)c=((x&15)<<12)|((bytes[i++]&63)<<6)|(bytes[i++]&63);else if(x>=192)c=((x&31)<<6)|(bytes[i++]&63);part.push(String.fromCodePoint(c));if(part.length>=4096){out.push(part.join(""));part=[]}}return out.join("")+part.join("")}
function pack250(raw){if(raw.length<100000)return raw;let bytes=utf8Encode250(raw),dict=new Map(),next=257,cur=-1,part=[],chunks=[],put=x=>{part.push(x+32);if(part.length===8192){chunks.push(String.fromCharCode(...part));part=[]}};for(let b of bytes){if(cur<0){cur=b;continue}let key=cur*256+b,v=dict.get(key);if(v!==undefined){cur=v;continue}put(cur);if(next<32760)dict.set(key,next++);else{put(256);dict.clear();next=257}cur=b}if(cur>=0)put(cur);let packed="SDZ250:"+chunks.join("")+String.fromCharCode(...part);return packed.length<raw.length?packed:raw}
function unpack250(raw){if(!raw?.startsWith("SDZ250:"))return raw;let max=32760,pre=new Int32Array(max),suf=new Uint8Array(max),stack=new Uint8Array(max+1),next=257,prev=-1,out=new Uint8Array(Math.max(1024,raw.length*3)),len=0;function emit(b){if(len>=30000000)throw Error("compressed save too large");if(len===out.length){let a=new Uint8Array(Math.min(30000000,out.length*2));a.set(out);out=a}out[len++]=b}for(let i=7;i<raw.length;i++){let code=raw.charCodeAt(i)-32;if(code===256){next=257;prev=-1;continue}if(code<0||code>=max||code>next||code===next&&prev<0||prev<0&&code>=256)throw Error("invalid compressed save");let special=code===next,k=special?prev:code,n=0;while(k>=257){if(k>=next||n>=max)throw Error("invalid compressed dictionary");stack[n++]=suf[k];k=pre[k]}if(k<0||k>255)throw Error("invalid byte");let first=k;stack[n++]=first;while(n)emit(stack[--n]);if(special)emit(first);if(prev>=0&&next<max){pre[next]=prev;suf[next]=first;next++}prev=code}return utf8Decode250(out.subarray(0,len))}
`;

function random32(seed) {
  return () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return seed >>> 0;
  };
}

const smallAlphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ012345';

function randomText(count, pick) {
  const pieces = [];
  for (let start = 0; start < count; start += 4096) {
    const chunk = [];
    for (let i = start; i < Math.min(start + 4096, count); i++) chunk.push(pick());
    pieces.push(chunk.join(''));
  }
  return pieces.join('');
}

function boundaryCases() {
  const picks = random32(3122026);
  const phrases = Array.from({length: 256}, (_, byte) => String.fromCharCode(byte));
  const dictionary = new Map();
  const input = [];
  const blocks = new Map();
  let current = -1;
  let next = 257;
  let emitted = 0;

  // Track just the first dictionary epoch to construct exact wire-format boundaries.
  function append(ch) {
    input.push(ch);
    const byte = ch.charCodeAt(0);
    if (current < 0) {
      current = byte;
      return;
    }
    const key = current * 256 + byte;
    const known = dictionary.get(key);
    if (known !== undefined) {
      current = known;
      return;
    }
    if (next >= 32760) throw new Error('unexpected capacity miss during boundary construction');
    dictionary.set(key, next);
    phrases[next++] = phrases[current] + ch;
    current = byte;
    emitted++;
    // EOF would emit the current phrase after the preceding emitted codes.
    if (emitted >= 8190 && emitted <= 8192) blocks.set(emitted + 1, input.join(''));
  }

  for (let i = 0; i < 120_000; i++) append('q');
  while (next < 32759) append(smallAlphabet[picks() % smallAlphabet.length]);
  const first = phrases[current][0];
  while (dictionary.has(current * 256 + first.charCodeAt(0))) append(first);
  const tail = phrases[current].slice(1) + first;
  // The last free dictionary code is assigned to phrase+first. Repeat this
  // sequence immediately, so EOF emits that code. One more byte forces a reset.
  append(first);
  for (const ch of tail) append(ch);
  if (current !== 32759 || next !== 32760) throw new Error('capacity edge construction failed');
  const capacity = input.join('');
  return [
    ...[8191, 8192, 8193].map(n => [`output-block-${n}`, blocks.get(n)]),
    ['dictionary-capacity', capacity],
    ['dictionary-boundary', capacity + '!'],
  ];
}

export async function loadCorpus312() {
  const entropy = random32(0x70636b31);
  const mixed = random32(0x70636b32);
  const pressureBlock = randomText(350_000, () => smallAlphabet[mixed() % smallAlphabet.length]);
  const synthetic = [
    ['empty', ''],
    ['threshold-below', 'a'.repeat(99_999)],
    ['threshold-at', 'a'.repeat(100_000)],
    ['threshold-above', 'a'.repeat(100_001)],
    ['repeated', '{"week":157,"club":"QA","cash":10498}\n'.repeat(10_000)],
    ['zh', '羽林之巅保存测试，阵容、周次与奖金。'.repeat(9000)],
    ['multilingual', 'English Français Ελληνικά العربية हिन्दी 日本語 한국어 中文 e\u0301\n'.repeat(4000)],
    ['emoji', '🏸🤾🏽‍♀️🇲🇾👩‍💻🫠🔑🎉\n'.repeat(17_000)],
    ['entropy-raw', randomText(160_000, () => String.fromCharCode(0x0800 + entropy() % 0xd000))],
    ...boundaryCases(),
    ['dictionary-resets', pressureBlock + 'a'.repeat(250_000) + pressureBlock],
    ['pressure-12m', ('A'.repeat(50_000) + pressureBlock).repeat(30)],
  ];
  const fixtureDir = new URL('../../tests/fixtures/', import.meta.url);
  const paths = [
    ['v1.9-match', 'v1.9-match.json.gz'],
    ['v1.9-club', 'v1.9-club.json.gz'],
    ...['v2.5-compressed', 'v2.9-team-live', 'cross-season-before', 'cross-season-after', 'long-career']
      .map(id => [id, `stage311/${id}.json.gz`]),
  ];
  const history = await Promise.all(paths.map(async ([id, path]) => ({
    id, group: 'history', raw: gunzipSync(await readFile(new URL(path, fixtureDir))).toString('utf8'),
  })));
  return [...synthetic.map(([id, raw]) => ({ id, raw, group: 'synthetic' })), ...history];
}
