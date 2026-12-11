// Builds assets/iconlib.json from the open-licence icon packages (run once; the output ships with the app).
//   npm pack @tabler/icons healthicons  →  extract  →  node tools/build-iconlib.mjs <tabler package dir> <healthicons package dir>
// Health Icons: CC0 1.0 (public domain) · Tabler Icons: MIT. Licences are copied to assets/icon-licenses/.
import {readFileSync, writeFileSync, readdirSync, statSync, mkdirSync, copyFileSync} from 'node:fs';
import path from 'node:path';
import {ROOT} from '../lib/paths.mjs';

const [tabler, health] = process.argv.slice(2);
if (!tabler || !health) { console.error('usage: node tools/build-iconlib.mjs <tabler/package> <healthicons/package>'); process.exit(1); }
const lib = {}, index = [];
const parse = svg => {
  const root = /<svg([^>]*)>/i.exec(svg)[1], vb = (/viewBox="([^"]+)"/.exec(root) || [, '0 0 24 24'])[1];
  const keep = ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin'].map(k => { const m = new RegExp(`\\s${k}="([^"]+)"`).exec(root); return m ? `${k}="${m[1]}"` : ''; }).filter(Boolean).join(' ');
  const body = svg.replace(/^[\s\S]*?<svg[^>]*>/i, '').replace(/<\/svg>\s*$/i, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<path stroke="none" d="M0 0h24v24H0z" fill="none"\s*\/>/g, '')
    .replace(/fill="#[0-9a-fA-F]{3,6}"/g, 'fill="currentColor"').replace(/stroke="#[0-9a-fA-F]{3,6}"/g, 'stroke="currentColor"').replace(/\s+/g, ' ').trim();
  return {vb, attrs: keep, body};
};
// Health Icons (outline, 48 px) — medical / health, with tags
const hmeta = JSON.parse(readFileSync(path.join(health, 'public/icons/meta-data.json'), 'utf8'));
for (const m of hmeta) {
  const f = path.join(health, 'public/icons/svg/outline', m.path + '.svg');
  let svg; try { svg = readFileSync(f, 'utf8'); } catch { continue; }
  const id = 'hi-' + m.id.replace(/[^a-z0-9-]/gi, '-').toLowerCase();
  lib[id] = parse(svg);
  index.push({id, name: m.id.replace(/[_-]+/g, ' ').toLowerCase(), title: (m.title || '').toLowerCase(), tags: (m.tags || []).filter(t => !/^dhis2:/.test(t)).map(t => t.toLowerCase()), cat: m.category, src: 'health'});
}
// Tabler (outline, 24 px) — everything else, with tags
const tmeta = JSON.parse(readFileSync(path.join(tabler, 'icons.json'), 'utf8'));
for (const [name, m] of Object.entries(tmeta)) {
  if (!m.styles?.outline) continue;
  let svg; try { svg = readFileSync(path.join(tabler, 'icons/outline', name + '.svg'), 'utf8'); } catch { continue; }
  if (/-off$/.test(name)) continue;                                   // "crossed-out" variants confuse search
  const id = 'tb-' + name; lib[id] = parse(svg);
  index.push({id, name: name.replace(/-/g, ' '), title: '', tags: (m.tags || []).map(t => String(t).toLowerCase()), cat: (m.category || '').toLowerCase(), src: 'tabler'});
}
mkdirSync(path.join(ROOT, 'assets', 'icon-licenses'), {recursive: true});
copyFileSync(path.join(health, 'LICENSE'), path.join(ROOT, 'assets', 'icon-licenses', 'healthicons-LICENSE.txt'));
copyFileSync(path.join(tabler, 'LICENSE'), path.join(ROOT, 'assets', 'icon-licenses', 'tabler-LICENSE.txt'));
writeFileSync(path.join(ROOT, 'assets', 'iconlib.json'), JSON.stringify({lib, index}));
console.log(`icon library: ${index.length} icons (${index.filter(x => x.src === 'health').length} Health Icons + ${index.filter(x => x.src === 'tabler').length} Tabler) → assets/iconlib.json (${(statSync(path.join(ROOT, 'assets', 'iconlib.json')).size / 1e6).toFixed(1)} MB)`);
void readdirSync;
