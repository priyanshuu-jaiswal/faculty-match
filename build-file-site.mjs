import {readFile, writeFile} from 'node:fs/promises';

const core = (await readFile(new URL('./core.mjs', import.meta.url), 'utf8'))
  .replace(/^export\s+/gm, '');
const app = (await readFile(new URL('./app.mjs', import.meta.url), 'utf8'))
  .replace(/^import\s+\{[^\n]+\}\s+from\s+['"]\.\/core\.mjs['"];?\s*\n/, '');
await writeFile(new URL('./app.js', import.meta.url), `${core.trim()}\n\n${app.trim()}\n`);
