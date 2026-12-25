// Tiny room relay for Comet Clobber '94 phone multiplayer.
// It does not run the game. One phone hosts and simulates; this process only
// forwards messages between the host and up to three joiners.
//
// Bind: 0.0.0.0:$PORT  (Render sets PORT; local default 8787)
// Health: GET /  and GET /health
import http from 'node:http';
import { WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT || 8787);
const HOST = '0.0.0.0';
const MAX_GUESTS = 3;
const REJOIN_MS = 12000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_MSG = 256 * 1024;

const rooms = new Map(); // code -> room

function send(ws, obj) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
}

function makeCode() {
  for (let n = 0; n < 40; n++) {
    let c = '';
    for (let i = 0; i < 4; i++) c += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    if (!rooms.has(c)) return c;
  }
  return null;
}

function makeToken() {
  return Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
}

function occupiedSlots(room) {
  const slots = [0];
  for (let s = 1; s <= MAX_GUESTS; s++) if (room.guests[s]) slots.push(s);
  return slots;
}

function closeRoom(room, reason) {
  rooms.delete(room.code);
  for (let s = 1; s <= MAX_GUESTS; s++) {
    const g = room.guests[s];
    if (!g) continue;
    if (g.timer) clearTimeout(g.timer);
    send(g.ws, { type: 'hostGone', reason: reason || 'Host left' });
    try { g.ws && g.ws.close(); } catch (e) { /* */ }
  }
  try { room.host && room.host.close(); } catch (e) { /* */ }
}

function dropGuest(room, slot) {
  const g = room.guests[slot];
  if (!g || g.dropped) return;
  g.dropped = true;
  g.ws = null;
  send(room.host, { type: 'peer', slot, state: 'drop' });
  g.timer = setTimeout(() => {
    if (!room.guests[slot] || !room.guests[slot].dropped) return;
    room.guests[slot] = null;
    send(room.host, { type: 'peer', slot, state: 'leave' });
  }, REJOIN_MS);
}

const server = http.createServer((req, res) => {
  const path = new URL(req.url || '/', 'http://x').pathname;
  if (path === '/' || path === '/health') {
    res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
    res.end('ok');
    return;
  }
  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('not found');
});

const wss = new WebSocketServer({ server, maxPayload: MAX_MSG });

wss.on('connection', ws => {
  ws.role = null;
  ws.room = null;
  ws.slot = null;
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', raw => {
    let msg;
    try { msg = JSON.parse(String(raw)); } catch (e) { send(ws, { type: 'error', message: 'Bad message' }); return; }
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'ping') { send(ws, { type: 'pong' }); return; }

    if (msg.type === 'host') {
      if (ws.role) { send(ws, { type: 'error', message: 'Already in a room' }); return; }
      const code = makeCode();
      if (!code) { send(ws, { type: 'error', message: 'Could not create a room' }); return; }
      const room = { code, host: ws, guests: [null, null, null, null], started: false };
      rooms.set(code, room);
      ws.role = 'host'; ws.room = room; ws.slot = 0;
      send(ws, { type: 'hosted', code, slot: 0, token: makeToken() });
      return;
    }

    if (msg.type === 'join') {
      if (ws.role) { send(ws, { type: 'error', message: 'Already in a room' }); return; }
      const code = String(msg.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const room = rooms.get(code);
      if (!room) { send(ws, { type: 'error', message: 'No room with that code' }); return; }
      if (room.started) { send(ws, { type: 'error', message: 'That game has already started' }); return; }
      let slot = 0;
      for (let s = 1; s <= MAX_GUESTS; s++) if (!room.guests[s]) { slot = s; break; }
      if (!slot) { send(ws, { type: 'error', message: 'That room is full' }); return; }
      const token = makeToken();
      room.guests[slot] = { ws, token, dropped: false, timer: null };
      ws.role = 'guest'; ws.room = room; ws.slot = slot; ws.token = token;
      send(ws, { type: 'joined', code, slot, token, peers: occupiedSlots(room) });
      send(room.host, { type: 'peer', slot, state: 'join' });
      return;
    }

    if (msg.type === 'rejoin') {
      if (ws.role) { send(ws, { type: 'error', message: 'Already in a room' }); return; }
      const code = String(msg.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const room = rooms.get(code);
      const token = String(msg.token || '');
      if (!room) { send(ws, { type: 'error', message: 'That session has ended' }); return; }
      let slot = 0;
      for (let s = 1; s <= MAX_GUESTS; s++) {
        const g = room.guests[s];
        if (g && g.token === token) { slot = s; break; }
      }
      if (!slot) { send(ws, { type: 'error', message: 'Could not rejoin that seat' }); return; }
      const g = room.guests[slot];
      if (g.timer) { clearTimeout(g.timer); g.timer = null; }
      if (g.ws && g.ws !== ws) { try { g.ws.close(); } catch (e) { /* */ } }
      g.ws = ws; g.dropped = false;
      ws.role = 'guest'; ws.room = room; ws.slot = slot; ws.token = token;
      send(ws, { type: 'rejoined', code, slot, token, started: !!room.started });
      send(room.host, { type: 'peer', slot, state: 'rejoin' });
      return;
    }

    const room = ws.room;
    if (!room) { send(ws, { type: 'error', message: 'Not in a room' }); return; }

    if (msg.type === 'start' && ws.role === 'host') {
      room.started = true;
      return;
    }

    if (msg.type === 'toHost' && ws.role === 'guest') {
      send(room.host, { type: 'from', slot: ws.slot, data: msg.data });
      return;
    }

    if (msg.type === 'toGuest' && ws.role === 'host') {
      const g = room.guests[msg.slot | 0];
      if (g && g.ws) send(g.ws, { type: 'from', slot: 0, data: msg.data });
      return;
    }

    if (msg.type === 'toAll' && ws.role === 'host') {
      for (let s = 1; s <= MAX_GUESTS; s++) {
        const g = room.guests[s];
        if (g && g.ws) send(g.ws, { type: 'from', slot: 0, data: msg.data });
      }
      return;
    }
  });

  ws.on('close', () => {
    const room = ws.room;
    if (!room) return;
    if (ws.role === 'host' && room.host === ws) {
      closeRoom(room, 'Host left');
      return;
    }
    if (ws.role === 'guest') {
      const g = room.guests[ws.slot];
      if (g && g.ws === ws) dropGuest(room, ws.slot);
    }
  });
});

const beat = setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { try { ws.terminate(); } catch (e) { /* */ } continue; }
    ws.isAlive = false;
    try { ws.ping(); } catch (e) { /* */ }
  }
}, 20000);

server.listen(PORT, HOST, () => {
  console.log(`comet-clobber relay on ${HOST}:${PORT}`);
});

function shutdown() {
  clearInterval(beat);
  for (const room of [...rooms.values()]) closeRoom(room, 'Relay shutting down');
  wss.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
