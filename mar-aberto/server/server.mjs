// The island's server, for playing from two places: it serves the game's files and, at /ws, keeps the islands
// (rooms.mjs) and writes each one to a file, so an island is there when only one of the two comes back.
//   node server/server.mjs            (PORT, default 8790; MAR_ABERTO_DATA_DIR, default ~/.mar-aberto/seas;
//                                      MAR_ABERTO_HOST, default 127.0.0.1 — 0.0.0.0 opens it on the local network)
// It listens on this machine only (127.0.0.1) unless MAR_ABERTO_HOST says otherwise; what brings it to the other
// person from outside the network is a proxy or a tunnel in front of it. Nothing is installed: Node alone.
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { accept } from './ws.mjs';
import { createRooms } from './rooms.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream',
  '.wasm': 'application/wasm', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
};
/** What of the game's folder is never served: the server itself, the tests, the tools, anything hidden. */
const PRIVATE = /^\/(server|test|tools|node_modules)(\/|$)|\/\./;

/** A store of islands as files: one JSON each, written whole and swapped in, so a crash never leaves half of one. */
export function fileStore(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const file = (id) => path.join(dir, `${id}.json`);
  const writing = new Map();
  return {
    async load(id) { try { return JSON.parse(await fsp.readFile(file(id), 'utf8')); } catch { return null; } },
    /** A sea's globe lives beside it as `<id>.globe.json`: made once, never changed. */
    async loadGlobe(id) { try { return JSON.parse(await fsp.readFile(path.join(dir, `${id}.globe.json`), 'utf8')); } catch { return null; } },
    async saveGlobe(id, globe) {
      const target = path.join(dir, `${id}.globe.json`), tmp = `${target}.${process.pid}.tmp`;
      await fsp.writeFile(tmp, JSON.stringify(globe));
      await fsp.rename(tmp, target);
    },
    /** Saves are chained per island: two in a row never interleave, and the last one wins. */
    save(id, record) {
      const text = JSON.stringify(record);
      const next = (writing.get(id) ?? Promise.resolve()).then(async () => {
        const tmp = `${file(id)}.${process.pid}.tmp`;
        await fsp.writeFile(tmp, text);
        await fsp.rename(tmp, file(id));
      }).catch((err) => console.error('save failed', id, err.message));
      writing.set(id, next);
      return next;
    },
  };
}

/** New islands one place may start in an hour. */
function newIslandLimit(perHour = 30) {
  const seen = new Map();
  return (from) => {
    const now = Date.now();
    const list = (seen.get(from) ?? []).filter((t) => now - t < 3600e3);
    if (list.length >= perHour) { seen.set(from, list); return false; }
    list.push(now); seen.set(from, list);
    return true;
  };
}

export function createServer({ dataDir, root = ROOT, log = console.log } = {}) {
  const store = fileStore(dataDir);
  const rooms = createRooms({ ...store, allowNew: newIslandLimit(), log: (...a) => log(new Date().toISOString(), ...a) });

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      let p = decodeURIComponent(url.pathname);
      if (p.endsWith('/')) p += 'index.html';
      const file = path.join(root, p);
      if ((req.method !== 'GET' && req.method !== 'HEAD') || PRIVATE.test(p) || !file.startsWith(root + path.sep)) { res.writeHead(404).end(); return; }
      const stat = await fsp.stat(file).catch(() => null);
      if (!stat || !stat.isFile()) { res.writeHead(404).end(); return; }
      res.writeHead(200, {
        'Content-Type': TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
        'Content-Length': stat.size,
        // The game changes while it is being made: a browser always asks again.
        'Cache-Control': 'no-cache',
      });
      if (req.method === 'HEAD') res.end(); else fs.createReadStream(file).pipe(res);
    } catch { res.writeHead(400).end(); }
  });

  // The open connections to /ws, so the server can drop them all (stopping, or a test of a line that falls).
  const sockets = new Set();
  server.dropConnections = () => { for (const s of sockets) s.destroy(); };
  server.on('upgrade', (req, socket, head) => {
    if (new URL(req.url, 'http://x').pathname !== '/ws') { socket.end('HTTP/1.1 404 Not Found\r\n\r\n'); return; }
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    const from = String(req.headers['cf-connecting-ip'] ?? req.headers['x-forwarded-for'] ?? socket.remoteAddress ?? '').split(',')[0].trim();
    const ws = accept(req, socket, head);
    if (!ws) return;
    const conn = rooms.connect({ send: (m) => ws.send(JSON.stringify(m)), close: () => ws.close(), from });
    // One message at a time per connection, in the order they came.
    let chain = Promise.resolve();
    ws.onmessage = (text) => { chain = chain.then(() => conn.message(text)).catch((err) => console.error('message failed', err.message)); };
    ws.onclose = () => { chain = chain.then(() => conn.closed()); };
  });
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 8790);
  const host = process.env.MAR_ABERTO_HOST ?? '127.0.0.1';
  const dataDir = process.env.MAR_ABERTO_DATA_DIR ?? path.join(os.homedir(), '.mar-aberto', 'seas');
  createServer({ dataDir }).listen(port, host, () => {
    // Open on every interface, the addresses the game answers at are the machine's own: print them.
    const open = host === '0.0.0.0' || host === '::';
    const at = open
      ? Object.values(os.networkInterfaces()).flat().filter((i) => i?.family === 'IPv4' && !i.internal).map((i) => `http://${i.address}:${port}/`)
      : [`http://${host}:${port}/`];
    console.log(`Mar Aberto: ${at.join('  ')}  (islands in ${dataDir})`);
  });
}
