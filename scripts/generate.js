#!/usr/bin/env node
/*
 * Brandon — put your brand on your UI.
 * Builds a design-system color palette from brand colors, plus an interactive preview and token files.
 *
 * Usage:
 *   npx brandon-ui --primary "#1F3A5F" [--secondary "#E85D3F"] [--tertiary "#F2C14E"]
 *                    [--light "#F7F5F0"] [--dark "#111418"] [--name "Acme"] [--out ./output]
 *                    [--error-hue 20 --error-chroma 0.18]  (same for warning, success, info)
 *                    [--neutral-tint 0.012] [--neutral-hue-from primary|secondary|tertiary|none]
 *                    [--categories 8 --categories-rotate 0 --categories-chroma 0.14]   (category colors for tags/charts)
 *                    [--categories-from-brand]   (categories 1–3 take the brand hues)
 *                    [--light-mode-text auto|light|dark] [--dark-mode-text auto|light|dark]   (solid button text; auto follows the primary)
 *
 * Writes to --out: preview.html, tokens.json (DTCG), tokens.css, tailwind-theme.css, summary.json
 * Prints a short JSON summary (suggestions + reasoning) to stdout.
 */
const fs = require('fs');
const path = require('path');
const E = require('./color-engine.js');

function parseArgs(argv) {
  const a = {};
  for (let i = 2; i < argv.length; i++) {
    const k = argv[i];
    if (!k.startsWith('--')) continue;
    const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true';
    a[k.slice(2)] = v;
  }
  return a;
}

const args = parseArgs(process.argv);
if (args.help || args.h || process.argv.length <= 2) {
  console.log(`Brandon: put your brand on your UI

Usage
  npx brandon-ui --primary "#1F3A5F" [--secondary "#E85D3F"] [--tertiary "#F2C14E"] [options]

Brand colors
  --primary, --secondary, --tertiary   Brand colors as hex (primary is required)
  --light, --dark                      Brand off-white / near-black neutrals (kept exactly)
  --name "Acme"                        Name shown in the preview page title

Output
  --out ./brandon-tokens               Folder for preview.html, tokens.json, tokens.css, tailwind-theme.css, summary.json

Adjustments
  --error-hue 20 --error-chroma 0.18   Same flags for warning, success, info
  --neutral-tint 0.016                 0 = pure gray
  --neutral-hue-from primary           primary | secondary | tertiary | none
  --categories 8                       Category colors for tags and charts (0 = off)
  --categories-from-brand              Categories 1–3 take the brand hues
  --categories-rotate 15               Rotate all category hues (degrees)
  --categories-chroma 0.14             Category intensity
  --light-mode-text auto|light|dark    Text on solid buttons (auto follows the primary)
  --dark-mode-text auto|light|dark

More: https://github.com/milen-gal/brandon`);
  process.exit(0);
}
const brand = {};
for (const k of ['primary', 'secondary', 'tertiary', 'light', 'dark']) {
  if (args[k]) {
    const hex = E.normalizeHex(args[k]);
    if (!hex) { console.error(`Invalid hex for --${k}: ${args[k]}`); process.exit(1); }
    brand[k] = hex;
  }
}
if (!brand.primary) { console.error('Missing --primary "#RRGGBB"'); process.exit(1); }

const overrides = {};
for (const k of ['error', 'warning', 'success', 'info']) {
  const h = args[`${k}-hue`], c = args[`${k}-chroma`];
  if (h != null || c != null) overrides[k] = { ...(h != null ? { h: +h } : {}), ...(c != null ? { c: +c } : {}) };
}
if (args['neutral-tint'] != null || args['neutral-hue-from']) {
  overrides.neutral = {};
  if (args['neutral-tint'] != null) overrides.neutral.c = +args['neutral-tint'];
  if (args['neutral-hue-from']) overrides.neutral.hueFrom = args['neutral-hue-from'];
}

const categories = args.categories ? { count: +args.categories, rotate: +(args['categories-rotate'] || 0), ...(args['categories-chroma'] ? { c: +args['categories-chroma'] } : {}), fromBrand: !!args['categories-from-brand'] } : { count: 0 };
const pal = E.buildPalette({ brand, overrides, categories });
const out = path.resolve(args.out || 'brandon-tokens');
fs.mkdirSync(out, { recursive: true });

// Preview page: engine + config inlined, so it is one self-contained file.
const root = path.resolve(__dirname, '..');
let html = fs.readFileSync(path.join(root, 'assets', 'preview-template.html'), 'utf8');
const engine = fs.readFileSync(path.join(__dirname, 'color-engine.js'), 'utf8');
const tone = (v) => (v === 'light' || v === 'dark' ? v : 'auto');
const btnText = { light: tone(args['light-mode-text']), dark: tone(args['dark-mode-text']) };
const config = JSON.stringify({ brand, overrides, btnText, categories }).replace(/</g, '\\u003c');
html = html.replace('/*__ENGINE__*/', () => engine);
html = html.replace(/\/\*__CONFIG__\*\/\{[^\n]*\};/, () => config + ';');
if (args.name) {
  const safe = String(args.name).replace(/[<>&"]/g, '');
  html = html.replace('<title>Brandon: put your brand on your UI</title>', `<title>${safe} colors · Brandon</title>`);
  html = html.replace('<h1>Put your brand on your UI</h1>', `<h1>${safe}: your brand on your UI</h1>`);
}
fs.writeFileSync(path.join(out, 'preview.html'), html);
fs.writeFileSync(path.join(out, 'tokens.json'), E.toDTCG(pal));
fs.writeFileSync(path.join(out, 'tokens.css'), E.toCSS(pal));
fs.writeFileSync(path.join(out, 'tailwind-theme.css'), E.toTailwind(pal));

const summary = {
  brand: pal.roles.map((r) => ({ role: r.role, hex: r.hex, hue: E.hueName(r.oklch.h), oklch: E.fmtOklch(r.oklch), anchoredAt: pal.anchors[r.role] })),
  neutral: { tint: pal.neutral.c, hueFrom: pal.neutral.hueFrom, reason: pal.neutral.reason },
  functional: Object.fromEntries(Object.entries(pal.functional).map(([k, f]) => [k, {
    hue: Math.round(f.h), hueName: E.hueName(f.h), chroma: f.c, base500: pal.scales[k][5].hex, reason: f.reason, flag: f.flag, overridden: f.overridden, hints: f.notes,
  }])),
  solidButtons: Object.fromEntries(['light', 'dark'].map((m) => [m, Object.fromEntries(Object.entries(E.solidRoles(pal, m, btnText[m])).filter(([k]) => k !== '_tone').map(([k, r]) => [k, {
    fill: `${k}-${r.fillStep}`, hover: `${k}-${r.hoverStep}`, text: r.textTone, contrast: r.ratio, note: r.note,
  }]))])),
  brandNotes: pal.brandNotes,
  categories: pal.categories.map((c) => ({ token: c.key, name: c.name, hue: Math.round(c.h), base500: c.scale[5].hex, notes: c.notes.map((n) => n.text) })),
  colorVision: E.cvdReport(pal, 'light', btnText.light).map((r) => ({ pair: `${r.a}/${r.b}`, status: r.status, worstFor: r.worstType, distance: r.worst })),
  settings: E.toSettings(pal, btnText),
  files: ['preview.html', 'tokens.json', 'tokens.css', 'tailwind-theme.css'].map((f) => path.join(out, f)),
};
fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));
