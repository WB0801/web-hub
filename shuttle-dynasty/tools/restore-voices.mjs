// Reproduce the audio bank and its attribution from the verified V3.0.0 release.
import { createHash } from 'node:crypto';
import { access, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const base = 'https://wb0801.github.io/web-hub/shuttle-dynasty/referee/neural-v1/';
const hashes = {
  'ATTRIBUTION.txt': 'f47018a4e2984952e46b28abfc6ca9a2b526f5aa506dcb58e880f2ad546edf1a',
  'en-female.json': '8a334ecf8f4d203337c9ab6542050b3d6d1d24d3585af0e5bd9cae97eb544265',
  'en-female.wav': '076c4686d4036eecb21d7bd2fd84a49cb9f32cd4dbc3a6caa9ee284cbcdb8ca0',
  'en-male.json': '936e41edf632a134f3c2fcb173f05e92786925bd78de755e2e1c7cca9fecd044',
  'en-male.wav': 'd6cb9824cd79a7b063aaaa39aa99120e22b5015bd1fe3471b65ddcfaa595eaf7',
  'zh-female.json': '60d8647db6e8a45c913f750a99795d1d2271fd4b4b8da1d798f811a1b87eedb5',
  'zh-female.wav': '7d3d9154e2e83c16d5f783ab855cbdda3c4e533e7aa8160999763f70971773e0',
  'zh-male.json': 'ed567f7f1e224845c1747efd6b91553b47d6d3e56545433ee71974297c609cb1',
  'zh-male.wav': 'de4857ddd47951664f14740dad0151d725ee1b3016440cbd0e0d77a50887f759'
};
const parent = fileURLToPath(new URL('../referee/', import.meta.url));
const target = join(parent, 'neural-v1');
await mkdir(parent, { recursive: true });
let exists = true;
try { await access(target); } catch (e) { if (e.code !== 'ENOENT') throw e; exists = false; }
const staging = exists ? null : await mkdtemp(join(parent, '.restore-'));
try {
  for (const [name, hash] of Object.entries(hashes)) {
    let data;
    if (exists) data = await readFile(join(target, name));
    else {
      const res = await fetch(base + name, { signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw Error(name + ': HTTP ' + res.status);
      data = Buffer.from(await res.arrayBuffer());
    }
    if (createHash('sha256').update(data).digest('hex') !== hash) throw Error(name + ': digest mismatch');
    if (staging) await writeFile(join(staging, name), data);
  }
  if (staging) await rename(staging, target);
  console.log('Verified V3.0.0 referee bank and attribution in ' + target);
} finally {
  if (staging) await rm(staging, { recursive: true, force: true });
}
