// Browser WebSocket client for the phone-multiplayer relay.
import { resolveRelayUrl } from './config.js';

export { resolveRelayUrl };

export class NetLink {
  constructor() {
    this.ws = null;
    this.url = '';
    this.role = null;
    this.slot = 0;
    this.code = '';
    this.token = '';
    this.onMessage = null;
    this.onClose = null;
    this.closed = false;
    this._ping = null;
  }

  connect(url) {
    this.url = url;
    this.closed = false;
    return new Promise((resolve, reject) => {
      let settled = false;
      let ws;
      try { ws = new WebSocket(url); } catch (e) {
        reject(new Error('Could not reach the game relay.'));
        return;
      }
      this.ws = ws;
      const fail = () => {
        if (settled) return;
        settled = true;
        reject(new Error('Could not reach the game relay.'));
      };
      const timer = setTimeout(() => { try { ws.close(); } catch (e) { /* */ } fail(); }, 8000);
      ws.addEventListener('open', () => {
        clearTimeout(timer);
        if (settled) return;
        settled = true;
        this._ping = setInterval(() => this.send({ type: 'ping' }), 15000);
        resolve();
      });
      ws.addEventListener('error', () => { clearTimeout(timer); fail(); });
      ws.addEventListener('close', () => {
        clearTimeout(timer);
        this._stopPing();
        if (!settled) { fail(); return; }
        if (!this.closed && this.onClose) this.onClose();
      });
      ws.addEventListener('message', ev => {
        let msg;
        try { msg = JSON.parse(ev.data); } catch (e) { return; }
        if (msg && msg.type === 'pong') return;
        if (this.onMessage) this.onMessage(msg);
      });
    });
  }

  send(obj) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(obj));
  }

  toHost(data) { this.send({ type: 'toHost', data }); }
  toGuest(slot, data) { this.send({ type: 'toGuest', slot, data }); }
  toAll(data) { this.send({ type: 'toAll', data }); }

  close() {
    this.closed = true;
    this._stopPing();
    if (this.ws) { try { this.ws.close(); } catch (e) { /* */ } }
    this.ws = null;
  }

  _stopPing() {
    if (this._ping) { clearInterval(this._ping); this._ping = null; }
  }
}

export function missingRelayMessage() {
  return 'Online play is not set up yet. The relay address is missing, so Host and Join cannot start a phone session. Local play on this device still works.';
}
