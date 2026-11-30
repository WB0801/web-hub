import { createHash, randomUUID } from 'node:crypto';
import { readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Script } from 'node:vm';

const paths = {
  template: 'src/game.template.html',
  codec: 'src/sdz250.js',
  court: 'src/court-renderer.js',
  event: 'src/event-results.js',
  mobile: 'src/mobile-ui.css',
  html: 'index.html',
  manifest: 'build-manifest.json'
};
const codecNames = ['utf8Encode250', 'utf8Decode250', 'pack250', 'unpack250'];
const exportLine = 'export { ' + codecNames.join(', ') + ' };\n';
const codecDeclaration = new RegExp('^function (' + codecNames.join('|') + ')\\s*\\(', 'gm');
export const marker = '/* @build:sdz250 */\n';
export const courtMarker = '/* @build:court-renderer */\n';
export const eventMarker = '/* @build:event-results */\n';
export const mobileMarker = '/* @build:mobile-ui */\n';
const modules = [
  { path:paths.court, slot:courtMarker, label:'Court', names:['createCourtRenderer315','makeCourtFrame315'] },
  { path:paths.event, slot:eventMarker, label:'Event', names:['eventResult321','resultCard321'] }
];
const sha256 = value => createHash('sha256').update(value, 'utf8').digest('hex');

function validateText(text, path) {
  if (text.startsWith('\ufeff') || text.includes('\r') || !text.endsWith('\n')) {
    throw Error(path + ' must be UTF-8 without BOM, with LF line endings and a final newline');
  }
}

export function renderGame(template, codec, court, event, mobile) {
  validateText(template, paths.template);
  const templateHash = sha256(template);
  if (mobile !== undefined || template.includes(mobileMarker)) {
    if (mobile === undefined) throw Error('Mobile stylesheet source is required');
    validateText(mobile, paths.mobile);
    const parts = template.split(mobileMarker);
    if (parts.length !== 2) throw Error('Mobile marker must occur exactly once');
    if (parts[0].lastIndexOf('<style>') <= parts[0].lastIndexOf('</style>') || !parts[1].includes('</style>')) {
      throw Error('Mobile marker must be inside the inline stylesheet');
    }
    if (/<\/style[\s>]/i.test(mobile)) throw Error('Mobile stylesheet contains a closing tag');
    template = parts.join(mobile);
  }
  validateText(codec, paths.codec);
  const pieces = template.split(marker);
  if (pieces.length !== 2) throw Error('Codec marker must occur exactly once');
  if ([...template.matchAll(codecDeclaration)].length) throw Error('Template already declares a codec function');
  if (!codec.endsWith(exportLine)) throw Error('Codec module must end with the declared export line');
  const classic = codec.slice(0, -exportLine.length);
  const declarations = [...classic.matchAll(codecDeclaration)].map(match => match[1]);
  if (declarations.join(',') !== codecNames.join(',')) throw Error('Codec declarations are missing, duplicated or out of order');

  const opening = pieces[0].lastIndexOf('<script>');
  const scriptBody = opening + '<script>'.length;
  const closing = template.indexOf('</script>', scriptBody);
  let html = inlineClassic(template, marker, classic, 'Codec');
  const sources = { [paths.template]: templateHash, [paths.codec]: sha256(codec),
    ...(mobile === undefined ? {} : { [paths.mobile]: sha256(mobile) }) };
  for (const [module, source] of modules.map((m,i)=>[m,[court,event][i]])) {
    const {path,slot,label,names}=module;
    if (source===undefined&&!template.includes(slot)) continue;
    if (source===undefined) throw Error(label+' module source is required');
    const offset = template.indexOf(slot);
    if (offset >= 0 && (offset < scriptBody || offset > closing)) {
      throw Error(label+' marker must be inside the classic script');
    }
    validateText(source,path);
    const exports='export { '+names.join(', ')+' };\n';
    if (!source.endsWith(exports)) throw Error(label+' module must end with the declared export line');
    const content=source.slice(0,-exports.length);
    for (const name of names) {
      const declaration = new RegExp('^function ' + name + '\\s*\\(', 'gm');
      if ([...content.matchAll(declaration)].length !== 1 || declaration.test(html)) {
        throw Error(label+' declaration is missing or duplicated: ' + name);
      }
    }
    html=inlineClassic(html,slot,content,label);
    sources[path]=sha256(source);
  }
  new Script(html.slice(scriptBody, html.indexOf('</script>', scriptBody)), { filename: paths.html });

  return {
    html,
    manifest: {
      schema: 1,
      algorithm: 'sha256',
      sources,
      outputs: { [paths.html]: sha256(html) }
    }
  };
}

function inlineClassic(template, slot, classic, label) {
  const parts = template.split(slot);
  if (parts.length !== 2) throw Error(label + ' marker must occur exactly once');
  const open = parts[0].lastIndexOf('<script>');
  if (open < 0 || parts[0].lastIndexOf('</script>') > open || !parts[1].includes('</script>')) {
    throw Error(label + ' marker must be inside the classic script');
  }
  if (/<\/script[\s>]/i.test(classic)) throw Error(label + ' cannot contain an HTML script terminator');
  return parts.join(classic);
}

async function equalFile(path, expected) {
  try { return expected.equals(await readFile(path)); }
  catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

async function replaceFile(path, content) {
  const temp = path + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temp, content, { flag: 'wx' });
    await rename(temp, path);
  } finally {
    await unlink(temp).catch(error => {
      if (error.code !== 'ENOENT') throw error;
    });
  }
}

export async function buildGame(project, { check = false } = {}) {
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  const [template, codec, court, event, mobile] = await Promise.all([paths.template, paths.codec, paths.court, paths.event, paths.mobile]
    .map(async name => decoder.decode(await readFile(resolve(project, name)))));
  const { html, manifest } = renderGame(template, codec, court, event, mobile);
  const outputs = [
    [paths.html, Buffer.from(html)],
    [paths.manifest, Buffer.from(JSON.stringify(manifest, null, 2) + '\n')]
  ];
  const stale = [];
  for (const [name, bytes] of outputs) {
    const path = resolve(project, name);
    if (await equalFile(path, bytes)) continue;
    if (check) stale.push(name);
    else await replaceFile(path, bytes);
  }
  if (stale.length) throw Error('Generated files are stale: ' + stale.join(', ') + '. Run npm run build.');
  return manifest;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const args = process.argv.slice(2);
    if (args.length > 1 || (args.length && args[0] !== '--check')) {
      throw Error('Usage: node tools/build.mjs [--check]');
    }
    const manifest = await buildGame(fileURLToPath(new URL('../', import.meta.url)), { check: args.length === 1 });
    console.log('index.html sha256 ' + manifest.outputs['index.html']);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
