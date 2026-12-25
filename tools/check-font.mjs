// Verify the generated font: metrics, glyph count, codepoint coverage, formats parse.
// Run with: bun run test
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const fonteditor = require('fonteditor-core');

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const fontsDir = join(root, 'fonts');
const FONT = 'tertium.icons';

let failures = 0;
function check(ok, label) {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}`);
  if (!ok) failures++;
}

function tables(data) {
  const num = data.readUInt16BE(4);
  const t = {};
  for (let i = 0; i < num; i++) {
    const tag = data.toString('latin1', 12 + i * 16, 16 + i * 16);
    t[tag] = { off: data.readUInt32BE(20 + i * 16), len: data.readUInt32BE(24 + i * 16) };
  }
  return t;
}

const ttf = readFileSync(join(fontsDir, `${FONT}.ttf`));
const t = tables(ttf);
const head = t.head.off;
check(ttf.readUInt32BE(0) === 0x00010000, 'ttf sfnt version');
check(ttf.readUInt16BE(head + 18) === 1024, 'units-per-em is 1024');
const hhea = t.hhea.off;
check(ttf.readInt16BE(hhea + 4) === 960 && ttf.readInt16BE(hhea + 6) === -64, 'hhea ascent/descent 960/-64');
const maxp = t.maxp.off;
const numGlyphs = ttf.readUInt16BE(maxp + 4);

// codepoints from style.css must be covered by the ttf cmap (format 4 and 12,
// platforms 0 and 3; svg2ttf emits both for dense and sparse ranges)
const style = readFileSync(join(root, 'style.css'), 'utf8');
const cps = [...style.matchAll(/\.icon-([a-z0-9-]+):before\s*\{\s*content:\s*"\\(e[0-9a-f]{3})"/g)]
  .map((m) => parseInt(m[2], 16));
check(new Set(cps).size === cps.length, 'style.css codepoints unique');
const svgNames = readdirSync(join(root, 'svg')).filter((f) => f.endsWith('.svg')).map((f) => f.slice(0, -4));
check(cps.length === svgNames.length, `one codepoint per svg (${cps.length} vs ${svgNames.length})`);

const cmap = t.cmap.off;
let covered = new Set();
for (let i = 0; i < ttf.readUInt16BE(cmap + 2); i++) {
  const rec = cmap + 4 + i * 8;
  const pid = ttf.readUInt16BE(rec), eid = ttf.readUInt16BE(rec + 2);
  const sub = cmap + ttf.readUInt32BE(rec + 4);
  const fmt = ttf.readUInt16BE(sub);
  if (pid !== 3 && pid !== 0) continue;
  if (fmt === 12) {
    const groups = ttf.readUInt32BE(sub + 12);
    for (let g = 0; g < groups; g++) {
      const go = sub + 16 + g * 12;
      const start = ttf.readUInt32BE(go);
      const end = ttf.readUInt32BE(go + 4);
      for (let c = start; c <= end && c <= 0xffff; c++) covered.add(c);
    }
    continue;
  }
  if (fmt !== 4) continue;
  const segCount = ttf.readUInt16BE(sub + 6) / 2;
  const endStart = sub + 14;
  const startStart = endStart + segCount * 2 + 2;
  for (let s = 0; s < segCount; s++) {
    const end = ttf.readUInt16BE(endStart + s * 2);
    const start = ttf.readUInt16BE(startStart + s * 2);
    for (let c = start; c <= end && c <= 0xffff; c++) covered.add(c);
  }
}
check(cps.every((cp) => covered.has(cp)), 'all codepoints present in ttf cmap');
check(numGlyphs >= cps.length + 1, `glyf has room for all glyphs (${numGlyphs})`);

// every other format parses
const woff = readFileSync(join(fontsDir, `${FONT}.woff`));
check(woff.toString('latin1', 0, 4) === 'wOFF', 'woff magic');
const back = fonteditor.woff2ttf(woff.buffer.slice(woff.byteOffset, woff.byteOffset + woff.byteLength));
check(back.byteLength > 0, 'woff roundtrips to ttf');
const eot = readFileSync(join(fontsDir, `${FONT}.eot`));
check(eot.readUInt32LE(0) > 0 && eot.readUInt32LE(0) <= eot.length, 'eot size field sane');
const svgFont = readFileSync(join(fontsDir, `${FONT}.svg`), 'utf8');
const glyphCount = (svgFont.match(/<glyph /g) || []).length;
check(glyphCount === svgNames.length, `svg font glyph count matches (${glyphCount})`);
// svgicons2svgfont turns fill:none placeholder rects into glyph subpaths; with
// TrueType's nonzero winding that would render every icon as a solid rectangle.
check(!/d="M0 960L1024 960L1024 -64L0 -64z/.test(svgFont), 'no full-em background rects in glyphs');

// fontconfig parses the ttf
try {
  execFileSync('fc-scan', [join(fontsDir, `${FONT}.ttf`)], { stdio: 'pipe' });
  check(true, 'fc-scan parses ttf');
} catch (e) {
  check(false, 'fc-scan parses ttf: ' + e.message);
}

console.log(failures ? `${failures} check(s) failed` : 'all checks passed');
process.exit(failures ? 1 : 0);