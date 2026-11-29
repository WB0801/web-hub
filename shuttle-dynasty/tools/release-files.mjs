import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildGame } from './build.mjs';

const project = fileURLToPath(new URL('../',import.meta.url));
await buildGame(project,{check:true});
const worker = await readFile(resolve(project,'sw.js'),'utf8');
const list = /\bconst FILES=\[([^\]]+)\]/.exec(worker)?.[1];
if (!list) throw Error('PWA core asset list is unavailable');
const assets = [...list.matchAll(/'([^']+)'/g)].map(([,name])=>name);
const bank = ['ATTRIBUTION.txt',...['en-female','en-male','zh-female','zh-male'].flatMap(
  name=>[name+'.json',name+'.wav'])].map(name=>'referee/neural-v1/'+name);
const files = ['index.html','sw.js',...assets,...bank].sort();
const rows = await Promise.all(files.map(async name=>{
  const bytes = await readFile(resolve(project,name));
  if (!bytes.length) throw Error(name+' is empty');
  return createHash('sha256').update(bytes).digest('hex')+'  '+name;
}));
process.stdout.write(rows.join('\n')+'\n');
