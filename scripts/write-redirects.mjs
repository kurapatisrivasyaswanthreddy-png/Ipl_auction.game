// Adds the single-page-app fallback to the Netlify build output.
// (The /api/rooms function declares its own path, which takes priority.)
import { writeFileSync } from 'node:fs';

writeFileSync('dist/_redirects', '/*  /index.html  200\n');
console.log('wrote dist/_redirects');
