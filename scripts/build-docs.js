// Copies public/architecture.html to docs/architecture.html with its CSS inlined,
// so the docs copy opens on its own (double-click it, or view it on GitHub Pages).
// Run: npm run docs
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { ROOT_DIR } from '../src/config.js';

const html = await readFile(path.join(ROOT_DIR, 'public', 'architecture.html'), 'utf8');
const css = await readFile(path.join(ROOT_DIR, 'public', 'css', 'architecture.css'), 'utf8');
const standalone = html
  .replace('<link rel="stylesheet" href="/css/architecture.css">', `<style>\n${css}</style>`)
  .replaceAll('href="/"', 'href="https://YOUR-SERVICE.onrender.com/"')
  .replaceAll('href="/compare"', 'href="https://YOUR-SERVICE.onrender.com/compare"');
await mkdir(path.join(ROOT_DIR, 'docs'), { recursive: true });
await writeFile(path.join(ROOT_DIR, 'docs', 'architecture.html'), standalone, 'utf8');
console.log('docs/architecture.html written');
