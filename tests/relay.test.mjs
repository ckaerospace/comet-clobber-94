import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { WebSocket } from 'ws';

const PORT = 18787;
let child;

function wait(ms) { return new Promise(r => setTimeout(r, ms)); }

function open() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
    const inbox = [];
    const waiters = [];
    ws.on('message', raw => {
      const msg = JSON.parse(String(raw));
      const i = waiters.findIndex(w => w.pred(msg));
      if (i >= 0) { const w = waiters.splice(i, 1)[0]; w.resolve(msg); }
      else inbox.push(msg);
    });
    ws.once('open', () => resolve({
      ws,
      send: obj => ws.send(JSON.stringify(obj)),
      next: (pred, ms = 2000) => new Promise((res, rej) => {
        const hit = inbox.findIndex(pred);
        if (hit >= 0) { res(inbox.splice(hit, 1)[0]); return; }
        const t = setTimeout(() => rej(new Error('timeout waiting for relay message')), ms);
        waiters.push({ pred, resolve: m => { clearTimeout(t); res(m); } });
      }),
      close: () => ws.close(),
    }));
    ws.once('error', reject);
  });
}

before(async () => {
  child = spawn(process.execPath, ['relay/server.mjs'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/health`);
      if (r.ok) return;
    } catch (e) { /* */ }
    await wait(50);
  }
  throw new Error('relay did not start');
});

after(() => { if (child) child.kill(); });

test('host, join, forward input and snapshot, guest drop, host leave', async () => {
  const host = await open();
  host.send({ type: 'host' });
  const hosted = await host.next(m => m.type === 'hosted');
  assert.equal(hosted.slot, 0);
  assert.match(hosted.code, /^[A-Z0-9]{4}$/);

  const guest = await open();
  guest.send({ type: 'join', code: hosted.code });
  const joined = await guest.next(m => m.type === 'joined');
  assert.equal(joined.slot, 1);
  const peerJoin = await host.next(m => m.type === 'peer' && m.state === 'join');
  assert.equal(peerJoin.slot, 1);

  host.send({ type: 'start' });
  guest.send({ type: 'toHost', data: { t: 'in', held: { thrust: true } } });
  const input = await host.next(m => m.type === 'from' && m.data && m.data.t === 'in');
  assert.equal(input.slot, 1);
  assert.equal(input.data.held.thrust, true);

  host.send({ type: 'toAll', data: { t: 'snap', ticks: 9, objs: [{ k: 'ship' }] } });
  const snap = await guest.next(m => m.type === 'from' && m.data && m.data.t === 'snap');
  assert.equal(snap.data.ticks, 9);

  guest.close();
  const drop = await host.next(m => m.type === 'peer' && m.state === 'drop');
  assert.equal(drop.slot, 1);

  const again = await open();
  again.send({ type: 'rejoin', code: hosted.code, token: joined.token });
  const rejoined = await again.next(m => m.type === 'rejoined');
  assert.equal(rejoined.slot, 1);
  await host.next(m => m.type === 'peer' && m.state === 'rejoin');

  host.close();
  const gone = await again.next(m => m.type === 'hostGone');
  assert.ok(gone.reason);
  again.close();
});

test('bad room code is rejected', async () => {
  const guest = await open();
  guest.send({ type: 'join', code: 'ZZZZ' });
  const err = await guest.next(m => m.type === 'error');
  assert.match(err.message, /No room/);
  guest.close();
});
