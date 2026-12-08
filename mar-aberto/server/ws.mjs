// A WebSocket server in the few lines this game needs (RFC 6455, text messages only), so the island's server
// has no dependency to install: the handshake, frames in and out, ping and close.
import { createHash } from 'node:crypto';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX = 64 * 1024;

/** A text frame, as the server sends it (never masked). */
export function frame(text, opcode = 1) {
  const body = Buffer.isBuffer(text) ? text : Buffer.from(String(text), 'utf8');
  const n = body.length;
  let head;
  if (n < 126) head = Buffer.from([0x80 | opcode, n]);
  else if (n < 65536) { head = Buffer.alloc(4); head[0] = 0x80 | opcode; head[1] = 126; head.writeUInt16BE(n, 2); }
  else { head = Buffer.alloc(10); head[0] = 0x80 | opcode; head[1] = 127; head.writeBigUInt64BE(BigInt(n), 2); }
  return Buffer.concat([head, body]);
}

/**
 * Answers an HTTP upgrade and returns the connection: { send(text), close(), onmessage, onclose }.
 * Returns null (and ends the socket) when the request is not a WebSocket handshake.
 */
export function accept(req, socket, head) {
  const key = req.headers['sec-websocket-key'];
  if ((req.headers.upgrade ?? '').toLowerCase() !== 'websocket' || !key) { socket.end('HTTP/1.1 400 Bad Request\r\n\r\n'); return null; }
  const answer = createHash('sha1').update(key + GUID).digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${answer}\r\n\r\n`);
  socket.setNoDelay(true);

  const conn = { onmessage: null, onclose: null, open: true };
  let buf = head && head.length ? Buffer.from(head) : Buffer.alloc(0);
  let parts = [], partsSize = 0;

  const end = () => {
    if (!conn.open) return;
    conn.open = false;
    socket.destroy();
    conn.onclose?.();
  };
  conn.send = (text) => { if (conn.open && socket.writable) socket.write(frame(text)); };
  conn.close = () => { if (conn.open && socket.writable) socket.write(frame(Buffer.alloc(0), 8)); end(); };

  function read() {
    for (;;) {
      if (buf.length < 2) return;
      const fin = (buf[0] & 0x80) !== 0, opcode = buf[0] & 0x0f, masked = (buf[1] & 0x80) !== 0;
      let len = buf[1] & 0x7f, at = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); at = 4; }
      else if (len === 127) { if (buf.length < 10) return; const big = buf.readBigUInt64BE(2); if (big > BigInt(MAX)) return end(); len = Number(big); at = 10; }
      // A browser always masks; a frame that does not, or one too large, ends the connection.
      if (!masked || len > MAX) return end();
      if (buf.length < at + 4 + len) return;
      const mask = buf.subarray(at, at + 4);
      const body = Buffer.from(buf.subarray(at + 4, at + 4 + len));
      for (let i = 0; i < len; i++) body[i] ^= mask[i & 3];
      buf = buf.subarray(at + 4 + len);
      if (opcode === 8) return conn.close();
      if (opcode === 9) { if (socket.writable) socket.write(frame(body, 10)); continue; }
      if (opcode === 10) continue;
      if (opcode !== 0 && opcode !== 1) return end();   // binary is not spoken here
      parts.push(body); partsSize += len;
      if (partsSize > MAX) return end();
      if (fin) {
        const text = Buffer.concat(parts).toString('utf8');
        parts = []; partsSize = 0;
        try { conn.onmessage?.(text); } catch { /* a message that breaks its handler breaks nothing else */ }
      }
    }
  }
  socket.on('data', (chunk) => { buf = buf.length ? Buffer.concat([buf, chunk]) : chunk; read(); });
  socket.on('close', end);
  socket.on('error', end);
  queueMicrotask(read);
  return conn;
}
