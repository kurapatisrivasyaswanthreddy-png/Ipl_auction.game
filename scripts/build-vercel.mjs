// Packs dist/ and the rooms API into .vercel/output (Vercel's Build Output API).
// The API runs in Mumbai: bids from India no longer travel to the US and back.
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

const OUT = '.vercel/output';
const FUNC = `${OUT}/functions/api/rooms.func`;
const json = (file, data) => writeFileSync(file, JSON.stringify(data, null, 2));

rmSync(OUT, { recursive: true, force: true });
mkdirSync(FUNC, { recursive: true });
cpSync('dist', `${OUT}/static`, { recursive: true });

await build({
  entryPoints: ['vercel/rooms.ts'],
  outfile: `${FUNC}/index.mjs`,
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
});
json(`${FUNC}/.vc-config.json`, {
  runtime: 'nodejs22.x',
  handler: 'index.mjs',
  launcherType: 'Nodejs',
  regions: ['bom1'],
  maxDuration: 15,
});
json(`${OUT}/config.json`, {
  version: 3,
  routes: [
    { src: '^/assets/.*$', headers: { 'cache-control': 'public, max-age=31536000, immutable' }, continue: true },
    { src: '^/api/rooms(?:/(.*))?$', dest: '/api/rooms?__path=$1' },
    { handle: 'filesystem' },
    // Every other page, e.g. /room/DMJDLB, is the app itself.
    { src: '^/(?!api/|assets/).*$', dest: '/index.html' },
  ],
});
console.log(`wrote ${OUT}`);
