// Build the tertium.icons font from svg/ entirely locally:
// svg -> SVG font (svgicons2svgfont) -> TTF (svg2ttf) -> WOFF/EOT (fonteditor-core),
// then regenerate style.css and demo.html. Run with: bun run build
import { SVGIcons2SVGFontStream } from 'svgicons2svgfont';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync, createReadStream } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const fonteditor = require('fonteditor-core');

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const svgDir = join(root, 'svg');
const fontsDir = join(root, 'fonts');
const FONT_NAME = 'tertium.icons';
const FONT_HEIGHT = 1024; // matches the historical font: units-per-em 1024, hhea 960/-64
const DESCENT = 64;

// Codepoints of already published icons stay put so existing users never break.
function readAssignedCodepoints() {
  const assigned = new Map();
  const stylePath = join(root, 'style.css');
  let old = '';
  try { old = readFileSync(stylePath, 'utf8'); } catch { /* first build */ }
  for (const m of old.matchAll(/\.icon-([a-z0-9-]+):before\s*\{\s*content:\s*"\\(e[0-9a-f]{3})"/g)) {
    assigned.set(m[1], parseInt(m[2], 16));
  }
  return assigned;
}

function assignCodepoints(names, assigned) {
  const known = readAssignedCodepoints();
  const result = new Map();
  let next = known.size ? Math.max(...known.values()) + 1 : 0xe900;
  for (const name of names) {
    if (known.has(name)) result.set(name, known.get(name));
    else result.set(name, next++);
  }
  if (new Set(result.values()).size !== names.length) throw new Error('duplicate codepoints assigned');
  return result;
}

async function buildSvgFont(names, codepoints) {
  const font = new SVGIcons2SVGFontStream({
    fontName: FONT_NAME,
    fontId: FONT_NAME,
    fontHeight: FONT_HEIGHT,
    descent: DESCENT,
    normalize: true,
  });
  const chunks = [];
  font.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
  const finished = new Promise((resolve, reject) => {
    font.on('end', resolve);
    font.on('error', reject);
  });
  for (const name of names) {
    const stream = createReadStream(join(svgDir, `${name}.svg`));
    stream.metadata = { name, unicode: [String.fromCodePoint(codepoints.get(name))] };
    font.write(stream);
  }
  font.end();
  await finished;
  return Buffer.concat(chunks);
}

function toByteArray(buf) {
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

// svg2ttf stamps head.created/head.modified with the current time; zero them and
// fix the head checksum so repeated builds produce byte-identical fonts.
function makeTtfDeterministic(path) {
  const buf = readFileSync(path);
  const numTables = buf.readUInt16BE(4);
  for (let i = 0; i < numTables; i++) {
    const rec = 12 + i * 16;
    if (buf.toString('latin1', rec, rec + 4) !== 'head') continue;
    const len = buf.readUInt32BE(rec + 12);
    const off = buf.readUInt32BE(rec + 8);
    buf.writeBigUInt64BE(0n, off + 20); // created
    buf.writeBigUInt64BE(0n, off + 28); // modified
    const adj = buf.readUInt32BE(off + 8);
    buf.writeUInt32BE(0, off + 8); // checksumAdjustment must be zero while summing
    let sum = 0;
    for (let o = 0; o < len; o += 4) {
      let word = 0;
      for (let b = 0; b < 4 && o + b < len; b++) word = (word << 8) | buf[off + o + b];
      sum = (sum + word) >>> 0;
    }
    buf.writeUInt32BE(sum, off + 8);
    buf.writeUInt32BE(sum, rec + 4); // directory checksum for head
    if (adj !== sum) console.warn('note: head checksum adjusted');
  }
  writeFileSync(path, buf);
}

function writeStyleCss(codepoints) {
  const ttf = readFileSync(join(fontsDir, `${FONT_NAME}.ttf`));
  const suffix = createHash('sha256').update(ttf).digest('hex').slice(0, 6);
  const names = [...codepoints.keys()].sort((a, b) => codepoints.get(a) - codepoints.get(b));
  const rules = names
    .map((n) => `.icon-${n}:before {\n  content: "\\${codepoints.get(n).toString(16)}";\n}`)
    .join('\n');
  const css = `@font-face {
  font-family: '${FONT_NAME}';
  src:  url('fonts/${FONT_NAME}.eot?${suffix}');
  src:  url('fonts/${FONT_NAME}.eot?${suffix}#iefix') format('embedded-opentype'),
    url('fonts/${FONT_NAME}.ttf?${suffix}') format('truetype'),
    url('fonts/${FONT_NAME}.woff?${suffix}') format('woff'),
    url('fonts/${FONT_NAME}.svg?${suffix}#${FONT_NAME}') format('svg');
  font-weight: normal;
  font-style: normal;
}

[class^="icon-"], [class*=" icon-"] {
  /* use !important to prevent issues with browser extensions that change fonts */
  font-family: '${FONT_NAME}' !important;
  speak: none;
  font-style: normal;
  font-weight: normal;
  font-variant: normal;
  text-transform: none;
  line-height: 1;

  /* Better Font Rendering =========== */
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

${rules}
`;
  writeFileSync(join(root, 'style.css'), css);
}

function glyphEntry(name, cp) {
  const hex = cp.toString(16);
  return `        <div class="glyph fs1">
            <div class="clearfix bshadow0 pbs">
                <span class="icon-${name}">

                </span>
                <span class="mls"> icon-${name}</span>
            </div>
            <fieldset class="fs0 size1of1 clearfix hidden-false">
                <input type="text" readonly value="${hex}" class="unit size1of2" />
                <input type="text" maxlength="1" readonly value="&#x${hex};" class="unitRight size1of2 talign-right" />
            </fieldset>
            <div class="fs0 bshadow0 clearfix hidden-true">
                <span class="unit pvs fgc1">liga: </span>
                <input type="text" readonly value="" class="liga unitRight" />
            </div>
        </div>`;
}

function writeDemoHtml(names, codepoints) {
  const entries = [...names]
    .sort((a, b) => codepoints.get(a) - codepoints.get(b))
    .map((n) => glyphEntry(n, codepoints.get(n)))
    .join('\n');
  const html = `<!doctype html>
<html>
<head>
    <meta charset="utf-8">
    <title>${FONT_NAME} Demo</title>
    <meta name="description" content="An icon font built locally from SVG">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <link rel="stylesheet" href="demo-files/demo.css">
    <link rel="stylesheet" href="style.css"></head>
<body>
    <div class="bgc1 clearfix">
        <h1 class="mhmm mvm"><span class="fgc1">Font Name:</span> ${FONT_NAME} <small class="fgc1">(Glyphs:&nbsp;${names.length})</small></h1>
    </div>
    <div class="clearfix mhl ptl">
        <h1 class="mvm mtn fgc1">Grid Size: 24 / 32</h1>
${entries}
    </div>

    <!--[if gt IE 8]><!-->
    <div class="mhl clearfix mbl">
        <h1>Font Test Drive</h1>
        <label>
            Font Size: <input id="fontSize" type="number" class="textbox0 mbm"
            min="8" value="48" />
            px
        </label>
        <input id="testText" type="text" class="phl size1of1 mvl"
        placeholder="Type some text to test..." value=""/>
        <div id="testDrive" class="icon-">&nbsp;
        </div>
    </div>
    <!--<![endif]-->
    <div class="bgc1 clearfix">
        <p class="mhl">Generated locally by <a href="https://github.com/Tertiumnon/tertium-icons/blob/develop/tools/build-font.mjs">tools/build-font.mjs</a></p>
    </div>

    <script src="demo-files/demo.js"></script>
</body>
</html>
`;
  writeFileSync(join(root, 'demo.html'), html);
}

async function main() {
  const names = readdirSync(svgDir)
    .filter((f) => f.endsWith('.svg'))
    .map((f) => f.slice(0, -4))
    .sort();
  if (!names.length) throw new Error('no svg icons found');
  const codepoints = assignCodepoints(names);

  const svgFont = await buildSvgFont(names, codepoints);
  const svgFontPath = join(fontsDir, `${FONT_NAME}.svg`);
  writeFileSync(svgFontPath, svgFont);

  const ttfPath = join(fontsDir, `${FONT_NAME}.ttf`);
  execFileSync(process.execPath, [join(root, 'node_modules', 'svg2ttf', 'svg2ttf.js'), svgFontPath, ttfPath]);
  makeTtfDeterministic(ttfPath);

  const ttf = readFileSync(ttfPath);
  const ab = toByteArray(ttf);
  writeFileSync(join(fontsDir, `${FONT_NAME}.woff`), Buffer.from(fonteditor.ttf2woff(ab)));
  writeFileSync(join(fontsDir, `${FONT_NAME}.eot`), Buffer.from(fonteditor.ttf2eot(ab)));

  writeStyleCss(codepoints);
  writeDemoHtml(names, codepoints);
  console.log(`built ${FONT_NAME}: ${names.length} glyphs, codepoints ${Math.min(...codepoints.values()).toString(16)}..${Math.max(...codepoints.values()).toString(16)}`);
}

main().catch((err) => { console.error(err); process.exit(1); });