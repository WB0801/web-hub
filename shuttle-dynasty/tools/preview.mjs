import http from 'node:http';
import https from 'node:https';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const prefix = '/web-hub/shuttle-dynasty/';
const root = fileURLToPath(new URL('../', import.meta.url));
const types = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8',
  webmanifest: 'application/manifest+json', png: 'image/png', webp: 'image/webp',
  svg: 'image/svg+xml', wav: 'audio/wav', json: 'application/json', txt: 'text/plain; charset=utf-8'
};
const published = /^(?:index\.html|sw\.js|manifest\.webmanifest|(?:logo|icon)\.svg|icon-(?:180|192|512)\.png|(?:founder-male|founder-female|home-hero)\.webp|referee\/neural-v1\/(?:(?:en|zh)-(?:male|female)\.(?:json|wav)|ATTRIBUTION\.txt))$/;

export async function startPreview({ port = 0, directory = root, tls } = {}) {
  const handler = async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (path === '/' || path === prefix.slice(0, -1)) {
      res.writeHead(302, { Location: prefix }).end();
      return;
    }
    const name = path.slice(prefix.length) || 'index.html';
    if (!['GET', 'HEAD'].includes(req.method) || !path.startsWith(prefix) || !published.test(name)) {
      res.writeHead(404).end();
      return;
    }
    try {
      const data = await readFile(resolve(directory, name));
      res.writeHead(200, { 'Content-Type': types[name.split('.').pop()],
        'Cache-Control': 'no-store', 'Content-Length': data.byteLength });
      res.end(req.method === 'HEAD' ? undefined : data);
    } catch (e) {
      res.writeHead(e.code === 'ENOENT' ? 404 : 500).end();
    }
  };
  const server = tls ? https.createServer(tls, handler) : http.createServer(handler);
  await new Promise((ok, fail) => server.once('error', fail).listen(port, '127.0.0.1', ok));
  return { url: (tls ? 'https' : 'http') + '://127.0.0.1:' + server.address().port + prefix,
    close: () => new Promise((ok, fail) => {
      server.close(e => e ? fail(e) : ok());
      server.closeAllConnections();
    }) };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const tls = process.env.PREVIEW_CERT || process.env.PREVIEW_KEY ? {
    cert: await readFile(process.env.PREVIEW_CERT), key: await readFile(process.env.PREVIEW_KEY)
  } : undefined;
  const server = await startPreview({ port: Number(process.argv[2] || 4173), tls });
  console.log(server.url);
}
