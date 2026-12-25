// Relay WebSocket URL for phone multiplayer.
// Local same-device play does not use it. Override for a local relay with:
//   ?relay=ws://127.0.0.1:8787
export const RELAY_URL = 'wss://comet-clobber-94-relay.onrender.com';

export function resolveRelayUrl() {
  try {
    const q = new URLSearchParams(location.search).get('relay');
    if (q) return q.trim();
  } catch (e) { /* */ }
  if (typeof window !== 'undefined' && window.CC94_RELAY) return String(window.CC94_RELAY).trim();
  return (RELAY_URL || '').trim();
}
