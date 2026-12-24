// Usage : node outils/version.mjs 0.4.0
// Fixe le numéro de version et l'ajoute à toutes les adresses de fichiers (?v=…),
// pour que les navigateurs chargent la nouvelle version au lieu de leur copie en cache.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

const v = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(v || '')) {
  console.error('Usage : node outils/version.mjs X.Y.Z');
  process.exit(1);
}
const marquer = (texte) => texte.replace(/((?:from |import\()\s*['"])(\.{1,2}\/[^'"?]+\.m?js)(\?v=[^'"]*)?(['"])/g, `$1$2?v=${v}$4`);

for (const f of readdirSync('js')) {
  if (!f.endsWith('.js')) continue;
  let t = marquer(readFileSync(`js/${f}`, 'utf8'));
  if (f === 'app.js') t = t.replace(/const VERSION = '[^']*';/, `const VERSION = '${v}';`);
  writeFileSync(`js/${f}`, t);
}
let html = readFileSync('index.html', 'utf8');
html = html.replace(/(src|href)="((?:js|css)\/[^"?]+)(\?v=[^"]*)?"/g, `$1="$2?v=${v}"`);
writeFileSync('index.html', html);
writeFileSync('version.json', JSON.stringify({ version: v }) + '\n');
console.log(`Version ${v} appliquée.`);
