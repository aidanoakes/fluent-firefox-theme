// Generates src/firefox-tokens.generated.ts from Firefox's design-system CSS.
//
// Usage: node scripts/generate.mjs [git-ref]
//   git-ref defaults to the pinned commit below. Pass "main" to pull the latest.
//
// What it resolves: the default (built-in, non-native, non-Nova, non-high-contrast)
// Firefox theme, i.e. tokens-shared.css overridden by the `tokens-browser-theme`
// layer of tokens-platform.css, for both light and dark color schemes.

import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const PINNED_REF = 'f6498ea8bb27b2d48a4013fab10d622125f33557';
const REPO = 'mozilla-firefox/firefox';
const FILES = [
  'toolkit/themes/shared/design-system/dist/tokens-shared.css',
  'toolkit/themes/shared/design-system/dist/tokens-platform.css',
];

// Firefox tokens exported to the theme (resolved per color scheme).
const EXPORTED = [
  'toolbox-background-color',
  'toolbar-background-color',
  'panel-background-color',
  'sidebar-background-color',
  'input-background-color',
  'toolbar-text-color',
  'panel-text-color',
  'text-color-deemphasized',
  'text-color-disabled',
  'border-color-interactive',
  'card-border-color',
  'popup-border-color',
  'button-background-color',
  'button-background-color-hover',
  'button-background-color-active',
  'button-text-color',
  'button-text-color-primary',
  'toolbarbutton-background-color-hover',
  'toolbarbutton-background-color-active',
  'color-accent-primary',
  'color-accent-primary-hover',
  'color-accent-primary-active',
  'color-accent-attention',
  'focus-outline-color',
  'link-color',
  'link-color-hover',
  'link-color-active',
  'text-color-error',
  'icon-color-critical',
  'icon-color-success',
  'icon-color-warning',
  'icon-color-information',
  'background-color-critical',
  'background-color-success',
  'background-color-warning',
  'background-color-information',
];
const PALETTES = ['gray', 'blue', 'cyan', 'red', 'green', 'yellow'];

// ---------------------------------------------------------------- CSS parsing

/** Returns [{ name, value, context: string[] }] for every custom property declaration. */
function parseDeclarations(css) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const stack = [];
  let buf = '';
  let depth = 0; // paren depth
  for (const ch of css) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (depth === 0 && ch === '{') {
      stack.push(buf.trim());
      buf = '';
    } else if (depth === 0 && (ch === ';' || ch === '}')) {
      const m = buf.trim().match(/^--([\w-]+)\s*:\s*([\s\S]+)$/);
      if (m) out.push({ name: m[1], value: m[2].trim().replace(/\s+/g, ' '), context: [...stack] });
      buf = '';
      if (ch === '}') stack.pop();
    } else {
      buf += ch;
    }
  }
  return out;
}

/** True if a block header only applies outside the default Firefox theme. */
function isExcludedContext(header) {
  if (/nova/i.test(header)) return true;
  if (/^@media\s+not\b/.test(header)) return false;
  return /forced-colors|-moz-native-theme|prefers-contrast|-moz-pref|prefers-color-scheme/.test(header);
}

function collectTokens(cssFiles) {
  const tokens = new Map();
  for (const { file, css } of cssFiles) {
    for (const d of parseDeclarations(css)) {
      if (d.context.some(isExcludedContext)) continue;
      // tokens-platform.css: the tokens-foundation layer (system colors) is followed by
      // the tokens-browser-theme layer, which overrides it for the default theme.
      // Later declarations win, matching the cascade. Any system color that is not
      // overridden makes the resolver throw rather than silently guess.
      tokens.set(d.name, d.value);
    }
  }
  return tokens;
}

// ---------------------------------------------------------------- color math

const clamp01 = x => Math.min(1, Math.max(0, x));
const srgbGamma = x => (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055);

function oklchToRgb(L, C, H) {
  const h = (H * Math.PI) / 180;
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  // Out-of-gamut values are clipped to sRGB, as browsers do when painting.
  return {
    r: clamp01(srgbGamma(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s)),
    g: clamp01(srgbGamma(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s)),
    b: clamp01(srgbGamma(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)),
  };
}

function hslToRgb(h, s, l) {
  const k = n => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return { r: f(0), g: f(8), b: f(4) };
}

const num = s => parseFloat(s);
const pct = s => (s.trim().endsWith('%') ? num(s) / 100 : num(s));

function splitTopLevel(s, sep = ',') {
  const parts = [];
  let depth = 0;
  let cur = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === sep && depth === 0) {
      parts.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

function parseFn(s) {
  const m = s.match(/^([\w-]+)\(([\s\S]*)\)$/);
  return m ? { fn: m[1], args: m[2] } : null;
}

function makeResolver(tokens, scheme) {
  const cache = new Map();
  let currentColor = null;

  function token(name, stack = []) {
    if (stack.includes(name)) throw new Error(`Cycle: ${[...stack, name].join(' -> ')}`);
    if (cache.has(name)) return cache.get(name);
    if (!tokens.has(name)) throw new Error(`Unknown token --${name}`);
    const v = color(tokens.get(name), [...stack, name]);
    cache.set(name, v);
    return v;
  }

  function color(expr, stack) {
    expr = expr.trim();
    const lower = expr.toLowerCase();
    if (lower === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
    if (lower === 'white') return { r: 1, g: 1, b: 1, a: 1 };
    if (lower === 'black') return { r: 0, g: 0, b: 0, a: 1 };
    if (lower === 'currentcolor') {
      // currentColor in toolbar/panel UI is the toolbar text color.
      currentColor ??= token('toolbar-text-color', stack);
      return currentColor;
    }
    if (expr.startsWith('#')) {
      let h = expr.slice(1);
      if (h.length === 3 || h.length === 4) h = [...h].map(c => c + c).join('');
      const v = i => parseInt(h.slice(i, i + 2), 16) / 255;
      return { r: v(0), g: v(2), b: v(4), a: h.length === 8 ? v(6) : 1 };
    }
    const f = parseFn(expr);
    if (!f) throw new Error(`Cannot resolve "${expr}" (system color?) in ${stack.join(' -> ')}`);
    const args = splitTopLevel(f.args);
    switch (f.fn) {
      case 'var':
        return tokens.has(args[0].slice(2)) || args.length === 1
          ? token(args[0].slice(2), stack)
          : color(args.slice(1).join(','), stack);
      case 'light-dark':
        return color(scheme === 'light' ? args[0] : args[1], stack);
      case 'rgb':
      case 'rgba': {
        const [r, g, b, a = '1'] = args.length >= 3 ? args : f.args.replace('/', ' ').split(/\s+/);
        return { r: num(r) / 255, g: num(g) / 255, b: num(b) / 255, a: pct(a) };
      }
      case 'hsl':
      case 'hsla': {
        const [h, s, l, a = '1'] = args;
        return { ...hslToRgb(num(h), pct(s), pct(l)), a: pct(a) };
      }
      case 'oklch': {
        const [main, alpha = '1'] = f.args.split('/');
        const [L, C, H] = main.trim().split(/\s+/);
        return { ...oklchToRgb(pct(L), num(C), num(H)), a: pct(alpha) };
      }
      case 'color-mix': {
        // color-mix(in srgb, A p%, B [q%]) with premultiplied alpha, per CSS Color 5.
        if (!/^in srgb$/.test(args[0])) throw new Error(`Unsupported color space: ${args[0]}`);
        const part = s => {
          const m = s.match(/^([\s\S]+?)\s+([\d.]+%)$/);
          return m ? { c: color(m[1], stack), p: pct(m[2]) } : { c: color(s, stack), p: null };
        };
        const A = part(args[1]);
        const B = part(args[2]);
        const p1 = A.p ?? 1 - B.p;
        const p2 = B.p ?? 1 - p1;
        const a = A.c.a * p1 + B.c.a * p2;
        const ch = k => (a === 0 ? 0 : (A.c[k] * A.c.a * p1 + B.c[k] * B.c.a * p2) / a);
        return { r: ch('r'), g: ch('g'), b: ch('b'), a };
      }
      default:
        throw new Error(`Unsupported function ${f.fn}() in ${stack.join(' -> ')}`);
    }
  }

  return { token, color: e => color(e, []) };
}

function toCss({ r, g, b, a }) {
  const to255 = x => Math.round(clamp01(x) * 255);
  if (a >= 0.9995) return '#' + [r, g, b].map(x => to255(x).toString(16).padStart(2, '0')).join('').toUpperCase();
  return `rgba(${to255(r)}, ${to255(g)}, ${to255(b)}, ${+a.toFixed(3)})`;
}

// ---------------------------------------------------------------- brand ramp

/**
 * Fluent needs 16 brand shades (10 = darkest .. 160 = lightest); Firefox has 10 blues.
 * Firefox's blues are placed at the Fluent steps below so that Fluent's light-theme
 * primary (step 80) is exactly Firefox's --color-blue-60 (its light accent).
 * Remaining steps continue Firefox's own OKLCH lightness/chroma curve at hue 260.
 */
function brandRamp(tokens) {
  const lc = name => {
    const m = tokens.get(name).match(/oklch\(([\d.]+)%\s+([\d.]+)\s+([\d.]+)/);
    return { L: num(m[1]) / 100, C: num(m[2]), H: num(m[3]) };
  };
  const placed = {
    50: 'color-blue-90', 60: 'color-blue-80', 70: 'color-blue-70', 80: 'color-blue-60',
    90: 'color-blue-50', 100: 'color-blue-40', 110: 'color-blue-30', 120: 'color-blue-20',
    130: 'color-blue-10', 150: 'color-blue-0',
  };
  const pts = Object.fromEntries(Object.entries(placed).map(([k, v]) => [k, lc(v)]));
  const H = pts[80].H;
  const lerp = (a, b, t) => ({ L: a.L + (b.L - a.L) * t, C: a.C + (b.C - a.C) * t, H });
  // Extrapolate darker steps along Firefox's step-to-step deltas (−7% L, −0.03 C per Firefox step).
  const dL = pts[60].L - pts[50].L;
  const dC = pts[60].C - pts[50].C;
  [40, 30, 20, 10].forEach((k, i) => {
    const n = i + 1;
    pts[k] = { L: pts[50].L - dL * n * 0.7, C: Math.max(0.03, pts[50].C - dC * n * 0.7), H };
  });
  pts[140] = lerp(pts[130], pts[150], 0.5);
  pts[160] = lerp(pts[150], { L: 1, C: 0, H }, 0.6);
  const ramp = {};
  for (let k = 10; k <= 160; k += 10) ramp[k] = toCss({ ...oklchToRgb(pts[k].L, pts[k].C, pts[k].H), a: 1 });
  return ramp;
}

// ---------------------------------------------------------------- main

const ref = process.argv[2] ?? PINNED_REF;
const cssFiles = [];
for (const file of FILES) {
  const url = `https://raw.githubusercontent.com/${REPO}/${ref}/${file}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} fetching ${url}`);
  cssFiles.push({ file, css: await res.text() });
}

const tokens = collectTokens(cssFiles);
const schemes = {};
for (const scheme of ['light', 'dark']) {
  const r = makeResolver(tokens, scheme);
  schemes[scheme] = Object.fromEntries(EXPORTED.map(n => [n, toCss(r.token(n))]));
}

const palette = {};
const neutral = makeResolver(tokens, 'light');
for (const p of PALETTES) {
  palette[p] = {};
  for (const name of [...tokens.keys()].filter(n => new RegExp(`^color-${p}-\\d+$`).test(n))) {
    palette[p][name.split('-').pop()] = toCss(neutral.token(name));
  }
}

const out = `// GENERATED by scripts/generate.mjs - do not edit by hand.
// Source: https://github.com/${REPO}/tree/${ref}
//   ${FILES.join('\n//   ')}
// Default Firefox theme (non-native, non-Nova, no forced colors / high contrast).

export const firefoxSource = { repo: '${REPO}', ref: '${ref}' } as const;

export const firefoxTokens = ${JSON.stringify(schemes, null, 2)} as const;

export const firefoxPalette = ${JSON.stringify(palette, null, 2)} as const;

export const firefoxBrandRamp = ${JSON.stringify(brandRamp(tokens), null, 2)} as const;
`;

const target = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'firefox-tokens.generated.ts');
await writeFile(target, out);
console.log(`Wrote ${target} from ${REPO}@${ref}`);
