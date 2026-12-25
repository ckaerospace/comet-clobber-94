// Relay WebSocket URL for phone multiplayer.
// Leave this empty until the relay web service exists. Local same-device play
// does not use it. After the relay is deployed, set this to its wss:// URL,
// for example: 'wss://comet-clobber-94-relay.onrender.com'
//
// For a local relay, you can also open the game with:
//   ?relay=ws://127.0.0.1:8787
export const RELAY_URL = '';

export function resolveRelayUrl() {
  try {
    const q = new URLSearchParams(location.search).get('relay');
    if (q) return q.trim();
  } catch (e) { /* */ }
  if (typeof window !== 'undefined' && window.CC94_RELAY) return String(window.CC94_RELAY).trim();
  return (RELAY_URL || '').trim();
}
