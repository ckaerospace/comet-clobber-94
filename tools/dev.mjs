// Run the static game and the local relay together.
import { spawn } from 'node:child_process';

const kids = [
  spawn(process.execPath, ['tools/serve.mjs', 'public', '8080'], { stdio: 'inherit' }),
  spawn(process.execPath, ['relay/server.mjs'], { stdio: 'inherit', env: { ...process.env, PORT: process.env.PORT || '8787' } }),
];
const stop = () => { for (const k of kids) try { k.kill(); } catch (e) { /* */ } };
process.on('SIGINT', () => { stop(); process.exit(0); });
process.on('SIGTERM', () => { stop(); process.exit(0); });
for (const k of kids) k.on('exit', code => { stop(); process.exit(code || 0); });
