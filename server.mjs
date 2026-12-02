import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import { GameService } from './src/game.mjs';
import { isVoiceCommand } from './src/room-voice.mjs';
import { SESSION_REPLACED } from './public/room-connection.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
export function createApp({ game = new GameService(), heartbeatMs = 5000 } = {}) {
  const server = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch { res.writeHead(400).end(); return; }
    if (pathname === '/health') { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ ok: true })); return; }
    const base = path.join(root, 'public');
    const name = pathname === '/' ? 'index.html' : pathname.slice(1);
    const filename = path.resolve(base, name);
    if (!filename.startsWith(base + path.sep) || name.includes('\0')) { res.writeHead(403).end(); return; }
    try {
      const data = await readFile(filename); res.setHeader('Content-Type', mime[path.extname(filename)] ?? 'application/octet-stream');
      res.setHeader('Cache-Control', 'no-cache'); res.end(req.method === 'HEAD' ? undefined : data);
    } catch { res.writeHead(404).end('Not found'); }
  });
  const wss = new WebSocketServer({ server, path: '/room', maxPayload: 16_384 });
  const liveness = new WeakMap();
  const activeSessions = new WeakMap();
  wss.on('connection', (socket, req) => {
    const origin = req.headers.origin;
    // This preview uses same-origin sockets; do not let unrelated sites drive a local room.
    try { if (origin && new URL(origin).host !== req.headers.host) { socket.close(1008, 'Origin not allowed'); return; } }
    catch { socket.close(1008, 'Origin not allowed'); return; }
    const health = { missed: 0, greeted: false };
    liveness.set(socket, health);
    socket.on('pong', () => { health.missed = 0; });
    let session, generation, messages = 0, voiceMessages = 0, since = Date.now();
    const send = value => { if (socket.readyState === 1) socket.send(JSON.stringify(value)); };
    socket.on('message', raw => {
      if (Date.now() - since > 10_000) { since = Date.now(); messages = 0; voiceMessages = 0; }
      try {
        const msg = JSON.parse(raw);
        if (session && isVoiceCommand(msg?.type)) {
          // Drop excess signaling without disconnecting a player from the game.
          // Always honor voice-leave so remote participants can release their connections.
          if (++voiceMessages > 90 && msg.type !== 'voice-leave') return;
        } else if (++messages > 120) { socket.close(1008, 'Too many requests'); return; }
        if (!session) {
          if (msg.type !== 'hello') { send({ type: 'error', message: '请先连接。' }); return; }
          session = game.connect(typeof msg.token === 'string' ? msg.token : null, send);
          generation = session.generation;
          health.greeted = true;
          const previous = activeSessions.get(session);
          activeSessions.set(session, socket);
          if (previous && previous !== socket) previous.close(SESSION_REPLACED, 'Replaced connection');
        } else {
          if (generation !== session.generation) { socket.close(SESSION_REPLACED, 'Replaced connection'); return; }
          game.command(session, msg);
        }
      } catch (error) {
        if (error instanceof SyntaxError) {
          if (++messages > 120) { socket.close(1008, 'Too many requests'); return; }
        } else console.error(error);
        send({ type: 'error', message: '请求未完成，请重试。' });
      }
    });
    socket.on('error', () => {});
    socket.on('close', () => {
      if (!session) return;
      if (activeSessions.get(session) === socket) activeSessions.delete(session);
      game.disconnect(session, generation);
    });
  });
  const heartbeat = setInterval(() => {
    for (const socket of wss.clients) {
      const health = liveness.get(socket);
      if (!health || socket.readyState !== WebSocket.OPEN) continue;
      if (health.missed >= 2) { socket.terminate(); continue; }
      health.missed++;
      socket.ping();
      // The browser cannot observe WebSocket control frames from application JavaScript.
      if (health.greeted) socket.send('{"type":"heartbeat"}');
    }
  }, heartbeatMs);
  heartbeat.unref();
  const interval = setInterval(() => game.tick(), 200); interval.unref();
  const close = () => new Promise(resolve => {
    clearInterval(heartbeat);
    clearInterval(interval);
    for (const ws of wss.clients) ws.terminate();
    wss.close();
    server.close(resolve);
  });
  return { server, game, close };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const app = createApp();
  const port = Number(process.env.PORT ?? 4173); const host = process.env.HOST ?? '127.0.0.1';
  app.server.listen(port, host, () => console.log(`2D样机：http://${host}:${port}`));
}
