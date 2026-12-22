/*
 * color-engine.js — Brand colors → design-system color tokens.
 *
 * All color math happens in OKLCH (perceptually uniform), then is mapped back
 * into the sRGB gamut. Works in Node (require) and in the browser (window.ColorEngine).
 *
 * Main entry: buildPalette({ brand, overrides }) → { roles, scales, functional, neutral, anchors }
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ColorEngine = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- Scale definition ----------
  const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
  // Target lightness per step for chromatic scales (close to Tailwind v4's OKLCH ramps).
  const L_COLOR = [0.971, 0.936, 0.885, 0.808, 0.707, 0.623, 0.546, 0.488, 0.424, 0.379, 0.282];
  // Neutral ramps sit a little wider at both ends.
  const L_NEUTRAL = [0.985, 0.967, 0.922, 0.870, 0.708, 0.556, 0.439, 0.371, 0.269, 0.205, 0.145];
  // Hue-aware lightness: Tailwind v4 gives warm hues (amber, yellow, lime) much lighter mid-steps than blues.
  // [hue at 500, L per step 50…950] for Tailwind's 17 chromatic families; interpolated by hue.
  const L_BY_HUE = [[16.4,[0.969,0.941,0.892,0.81,0.712,0.645,0.586,0.514,0.455,0.41,0.271]],[25.3,[0.971,0.936,0.885,0.808,0.704,0.637,0.577,0.505,0.444,0.396,0.258]],[47.6,[0.98,0.954,0.901,0.837,0.75,0.705,0.646,0.553,0.47,0.408,0.266]],[70.1,[0.987,0.962,0.924,0.879,0.828,0.769,0.666,0.555,0.473,0.414,0.279]],[86,[0.987,0.973,0.945,0.905,0.852,0.795,0.681,0.554,0.476,0.421,0.286]],[130.8,[0.986,0.967,0.938,0.897,0.841,0.768,0.648,0.532,0.453,0.405,0.274]],[149.6,[0.982,0.962,0.925,0.871,0.792,0.723,0.627,0.527,0.448,0.393,0.266]],[162.5,[0.979,0.95,0.905,0.845,0.765,0.696,0.596,0.508,0.432,0.378,0.262]],[182.5,[0.984,0.953,0.91,0.855,0.777,0.704,0.6,0.511,0.437,0.386,0.277]],[215.2,[0.984,0.956,0.917,0.865,0.789,0.715,0.609,0.52,0.45,0.398,0.302]],[237.3,[0.977,0.951,0.901,0.828,0.746,0.685,0.588,0.5,0.443,0.391,0.293]],[259.8,[0.97,0.932,0.882,0.809,0.707,0.623,0.546,0.488,0.424,0.379,0.282]],[277.1,[0.962,0.93,0.87,0.785,0.673,0.585,0.511,0.457,0.398,0.359,0.257]],[292.7,[0.969,0.943,0.894,0.811,0.702,0.606,0.541,0.491,0.432,0.38,0.283]],[303.9,[0.977,0.946,0.902,0.827,0.714,0.627,0.558,0.496,0.438,0.381,0.291]],[322.1,[0.977,0.952,0.903,0.833,0.74,0.667,0.591,0.518,0.452,0.401,0.293]],[354.3,[0.971,0.948,0.899,0.823,0.718,0.656,0.592,0.525,0.459,0.408,0.284]]];
  function lTargetsFor(h) {
    const n = L_BY_HUE.length;
    for (let i = 0; i < n; i++) {
      const [h1, l1] = L_BY_HUE[i], [h2raw, l2] = L_BY_HUE[(i + 1) % n];
      const h2 = i + 1 < n ? h2raw : h2raw + 360;
      let x = h;
      if (i + 1 === n && x < h1) x += 360;
      if (x >= h1 && x <= h2) {
        const t = (x - h1) / (h2 - h1 || 1);
        return l1.map((v, k) => v + (l2[k] - v) * t);
      }
    }
    // h below the first entry: wrap between the last and first
    const [hl, ll] = L_BY_HUE[n - 1], [hf, lf] = L_BY_HUE[0];
    const t = (h + 360 - hl) / (hf + 360 - hl);
    return ll.map((v, k) => v + (lf[k] - v) * t);
  }
  // Chroma as a share of the scale's peak: Tailwind v4's average falloff (lighter on the dark end than before).
  const C_CURVE = [0.086, 0.208, 0.4, 0.661, 0.905, 1.0, 0.98, 0.857, 0.705, 0.566, 0.4];
  // Neutral tint rises toward the dark end (like Tailwind slate/gray and Primer): clean light UI, branded dark UI.
  const N_CURVE = [0.15, 0.2, 0.3, 0.45, 0.75, 0.9, 0.95, 1, 1, 1, 0.95];

  // ---------- Conversions ----------
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const toLin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const fromLin = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);

  function normalizeHex(hex) {
    if (typeof hex !== 'string') return null;
    let h = hex.trim().replace(/^#/, '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
    return '#' + h.toLowerCase();
  }
  function hexToRgb(hex) {
    const h = normalizeHex(hex);
    if (!h) return null;
    return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  }
  function rgbToHex(rgb) {
    return '#' + rgb.map((v) => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0')).join('');
  }
  function linToOklab([r, g, b]) {
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ];
  }
  function oklabToLin([L, a, b]) {
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ];
  }
  function hexToOklch(hex) {
    const rgb = hexToRgb(hex);
    if (!rgb) return null;
    const [L, a, b] = linToOklab(rgb.map(toLin));
    const c = Math.sqrt(a * a + b * b);
    let h = (Math.atan2(b, a) * 180) / Math.PI;
    if (h < 0) h += 360;
    return { l: L, c, h: c < 0.002 ? 0 : h };
  }
  function oklchToLin({ l, c, h }) {
    const r = (h * Math.PI) / 180;
    return oklabToLin([l, c * Math.cos(r), c * Math.sin(r)]);
  }
  const inGamut = (lin) => lin.every((v) => v >= -1e-4 && v <= 1 + 1e-4);
  // Keep lightness and hue, reduce chroma until the color fits in sRGB.
  function gamutMap({ l, c, h }) {
    l = clamp(l, 0, 1);
    if (inGamut(oklchToLin({ l, c, h }))) return { l, c, h };
    let lo = 0, hi = c;
    for (let i = 0; i < 22; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(oklchToLin({ l, c: mid, h }))) lo = mid; else hi = mid;
    }
    return { l, c: lo, h };
  }
  function oklchToHex(o) {
    const g = gamutMap(o);
    return rgbToHex(oklchToLin(g).map((v) => fromLin(clamp(v, 0, 1))));
  }
  function luminance(hex) {
    const [r, g, b] = hexToRgb(hex).map(toLin);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function contrast(a, b) {
    const la = luminance(a), lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }
  function hueDist(a, b) {
    const d = Math.abs(a - b) % 360;
    return d > 180 ? 360 - d : d;
  }
  // Signed shortest rotation from a to b, in degrees.
  function hueDelta(a, b) {
    return ((b - a + 540) % 360) - 180;
  }
  const wrap = (h) => ((h % 360) + 360) % 360;

  const HUE_NAMES = [
    [12, 'rose'], [32, 'red'], [60, 'orange'], [92, 'amber'], [118, 'yellow'], [140, 'lime'],
    [172, 'green'], [200, 'teal'], [232, 'cyan'], [268, 'blue'], [285, 'indigo'], [312, 'violet'],
    [338, 'magenta'], [361, 'pink'],
  ];
  function hueName(h) {
    for (const [max, name] of HUE_NAMES) if (h < max) return name;
    return 'pink';
  }

  // ---------- Scale generation ----------
  /**
   * generateScale({ h, c, anchors, lTargets, cCurve, hueDrift })
   * anchors: [{ hex }] — brand colors that must appear exactly at their nearest step.
   */
  function generateScale(opts) {
    const lT = opts.lTargets || lTargetsFor(wrap(opts.h));
    const cC = opts.cCurve || C_CURVE;
    const anchors = (opts.anchors || [])
      .map((a) => ({ hex: normalizeHex(a.hex), label: a.label }))
      .filter((a) => a.hex)
      .map((a) => {
        const o = hexToOklch(a.hex);
        let idx = 0, best = Infinity;
        lT.forEach((t, i) => { const d = Math.abs(t - o.l); if (d < best) { best = d; idx = i; } });
        return { ...a, o, idx, delta: o.l - lT[idx] };
      });
    // Two anchors can't share a step: keep the first.
    const used = new Set();
    const anc = anchors.filter((a) => (used.has(a.idx) ? false : used.add(a.idx)));

    const h = opts.h, peakC = opts.c;
    const mid = anc.length ? anc[0].idx : 5;
    const out = [];
    let prevL = 1.01;
    STEPS.forEach((step, i) => {
      const exact = anc.find((a) => a.idx === i);
      if (exact) {
        out.push({ step, hex: exact.hex, oklch: exact.o, anchor: true, anchorLabel: exact.label || null });
        prevL = exact.o.l;
        return;
      }
      // Lightness: target, bent toward the nearest anchor so the ramp stays smooth around it.
      let l = lT[i];
      if (anc.length) {
        const near = anc.reduce((p, a) => (Math.abs(a.idx - i) < Math.abs(p.idx - i) ? a : p));
        const w = Math.max(0, 1 - Math.abs(i - near.idx) / 3);
        l += near.delta * w;
      }
      // Keep the ramp strictly darker step by step, and leave room for any anchor further down.
      const nextAnchor = anc.filter((a) => a.idx > i).sort((a, b) => a.idx - b.idx)[0];
      if (nextAnchor) l = Math.max(l, nextAnchor.o.l + 0.012 * (nextAnchor.idx - i));
      l = Math.min(l, prevL - 0.012);
      // Hue drift: yellows and ambers go muddy-olive when darkened; turn them toward orange instead.
      let hh = h;
      if (opts.hueDrift !== false && h >= 50 && h <= 118 && i > mid) hh = h - 16 * ((i - mid) / (STEPS.length - 1 - mid || 1));
      let c = peakC * cC[i];
      // Between a vivid brand anchor and the scale's peak (500–600), never drop below the brand's own chroma,
      // so pastel and neon brand colors don't stick out of their own ramp.
      if (opts.keepAnchorChroma && anc.length) {
        const a0 = anc[0];
        if ((i > a0.idx && i <= 5) || (i < a0.idx && i >= 6)) c = Math.max(c, a0.o.c);
      }
      const g = gamutMap({ l, c, h: wrap(hh) });
      out.push({ step, hex: oklchToHex(g), oklch: g, anchor: false });
      prevL = l;
    });
    return out.map((s) => {
      const cw = contrast(s.hex, '#ffffff'), cb = contrast(s.hex, '#000000');
      return { ...s, contrastWhite: +cw.toFixed(2), contrastBlack: +cb.toFixed(2), textOn: cw >= 4.5 || cw >= cb ? '#ffffff' : '#000000' };
    });
  }

  // Peak chroma for a brand scale, derived from the brand color at its anchor step.
  function brandScale(hex, label) {
    const o = hexToOklch(hex);
    const lT = o.c < 0.02 ? L_COLOR : lTargetsFor(o.h);
    let idx = 0, best = Infinity;
    lT.forEach((t, i) => { const d = Math.abs(t - o.l); if (d < best) { best = d; idx = i; } });
    const peak = Math.min(o.c / C_CURVE[idx], o.c * 2.2, 0.37);
    return generateScale({ h: o.h, c: Math.max(peak, o.c), anchors: [{ hex, label }], keepAnchorChroma: true, lTargets: lT });
  }

  // ---------- Functional color suggestions ----------
  const FUNCTIONAL = {
    error:   { label: 'Error',   center: 25,  range: [14, 38],   alts: [] },
    warning: { label: 'Warning', center: 72,  range: [58, 90],   alts: [] },
    success: { label: 'Success', center: 150, range: [136, 168], alts: [178] },
    info:    { label: 'Info',    center: 255, range: [240, 266], alts: [292, 215] },
  };
  const ROLE_NAMES = { primary: 'primary', secondary: 'secondary', tertiary: 'tertiary' };

  function suggestFunctional(brandRoles) {
    const chromatic = brandRoles.filter((b) => b.oklch.c >= 0.045);
    const avgC = chromatic.length ? chromatic.reduce((s, b) => s + b.oklch.c, 0) / chromatic.length : 0.15;
    const baseC = clamp(avgC, 0.12, 0.2);
    const intensity = avgC < 0.09 ? 'muted' : avgC > 0.2 ? 'vivid' : 'balanced';
    const minDist = (h) => (chromatic.length ? Math.min(...chromatic.map((b) => hueDist(h, b.oklch.h))) : 180);

    const result = {};
    for (const [key, f] of Object.entries(FUNCTIONAL)) {
      let h = f.center, flag = null, reason;
      const nearest = chromatic.slice().sort((a, b) => hueDist(f.center, a.oklch.h) - hueDist(f.center, b.oklch.h))[0];
      // Each state keeps a floor of intensity so it still signals: errors need the most urgency.
      const cKey = key === 'error' ? clamp(baseC, 0.165, 0.21)
        : key === 'warning' ? clamp(baseC, 0.15, 0.19)
        : key === 'success' ? clamp(baseC * 0.95, 0.135, 0.19)
        : clamp(baseC, 0.13, 0.2);

      if (nearest && hueDist(f.center, nearest.oklch.h) < 28) {
        const cands = [f.center, f.range[0], f.range[1], ...f.alts];
        let best = f.center, bestScore = -1;
        for (const cand of cands) {
          const score = minDist(cand) - (f.alts.includes(cand) ? 6 : 0); // small preference for staying in the classic range
          if (score > bestScore) { bestScore = score; best = cand; }
        }
        h = best;
        const who = `your ${ROLE_NAMES[nearest.role]} (${nearest.hex}, ${hueName(nearest.oklch.h)})`;
        if (f.alts.includes(h)) {
          reason = `${who.charAt(0).toUpperCase() + who.slice(1)} already owns the ${hueName(f.center)} territory, so ${f.label} moves to ${hueName(h)} to stay distinguishable from brand UI.`;
        } else {
          reason = `Shifted toward ${hueName(h)} (${Math.round(h)}°), away from ${who}, so ${f.label.toLowerCase()} states don't read as brand accents.`;
        }
        if (minDist(h) < 18) {
          flag = 'close-to-brand';
          reason += ` It is still close to your brand hue: pair it with an icon and a clear label, and keep the brand color off ${f.label.toLowerCase()}-like UI (alerts, destructive buttons).`;
        }
      } else {
        // No conflict: nudge a few degrees toward the nearest brand hue for cohesion.
        if (nearest && hueDist(f.center, nearest.oklch.h) < 90) {
          const nudge = clamp(hueDelta(f.center, nearest.oklch.h), -5, 5);
          h = clamp(f.center + nudge, f.range[0], f.range[1]);
        }
        const moved = Math.round(h) !== f.center;
        reason = `Classic ${hueName(h)} for ${f.label.toLowerCase()}` + (moved ? `, nudged ${Math.abs(Math.round(h - f.center))}° toward your ${ROLE_NAMES[nearest.role]} for cohesion` : '') + `, with intensity matched to your ${intensity} palette.`;
      }
      result[key] = { label: f.label, h: wrap(h), c: +cKey.toFixed(3), reason, flag };
    }
    return result;
  }

  function suggestNeutral(brandRoles, light, dark) {
    const primary = brandRoles.find((b) => b.role === 'primary');
    const chromatic = primary && primary.oklch.c >= 0.045;
    return {
      h: primary ? primary.oklch.h : 0,
      c: chromatic ? 0.016 : 0,
      hueFrom: 'primary',
      reason: chromatic
        ? `Grays carry a faint tint of your primary (${hueName(primary.oklch.h)}), so surfaces and borders feel part of the brand instead of default gray.`
        : 'Your primary is black, white or gray, so neutrals stay pure gray.',
      anchors: [light, dark].filter(Boolean),
    };
  }

  // ---------- Palette ----------
  /**
   * buildPalette({ brand: { primary, secondary?, tertiary?, light?, dark? }, overrides?: { error:{h,c}, ..., neutral:{c, hueFrom} } })
   */
  function buildPalette(input) {
    const brand = input.brand || {};
    const overrides = input.overrides || {};
    const roles = [];
    for (const role of ['primary', 'secondary', 'tertiary']) {
      const hex = normalizeHex(brand[role]);
      if (hex) roles.push({ role, hex, oklch: hexToOklch(hex) });
    }
    if (!roles.length) throw new Error('A primary brand color (hex) is required.');
    const light = normalizeHex(brand.light), dark = normalizeHex(brand.dark);

    const scales = {}, anchors = {};
    for (const r of roles) {
      scales[r.role] = brandScale(r.hex, r.role);
      anchors[r.role] = scales[r.role].find((s) => s.anchor).step;
    }

    // Neutral
    const nSug = suggestNeutral(roles, light, dark);
    const nOv = overrides.neutral || {};
    const hueFrom = nOv.hueFrom || nSug.hueFrom;
    const hueSrc = roles.find((r) => r.role === hueFrom) || roles[0];
    const nC = nOv.c != null ? nOv.c : nSug.c;
    const nAnchors = [];
    if (light) nAnchors.push({ hex: light, label: 'light' });
    if (dark) nAnchors.push({ hex: dark, label: 'dark' });
    scales.neutral = generateScale({ h: hueFrom === 'none' ? 0 : hueSrc.oklch.h, c: hueFrom === 'none' ? 0 : nC, anchors: nAnchors, lTargets: L_NEUTRAL, cCurve: N_CURVE, hueDrift: false });
    const neutral = { ...nSug, c: nC, hueFrom, suggested: { c: nSug.c, hueFrom: nSug.hueFrom }, overridden: !!(nOv.c != null || nOv.hueFrom) };

    // Functional
    const sug = suggestFunctional(roles);
    const functional = {};
    for (const key of Object.keys(FUNCTIONAL)) {
      const ov = overrides[key] || {};
      const h = ov.h != null ? wrap(+ov.h) : sug[key].h;
      const c = ov.c != null ? +ov.c : sug[key].c;
      functional[key] = { ...sug[key], h, c, suggested: { h: sug[key].h, c: sug[key].c }, overridden: ov.h != null || ov.c != null };
      if (functional[key].overridden) functional[key].reason = `Adjusted by you. The suggestion was ${hueName(sug[key].h)} (${Math.round(sug[key].h)}°) at intensity ${sug[key].c.toFixed(3)}: ${sug[key].reason.charAt(0).toLowerCase() + sug[key].reason.slice(1)}`;
      scales[key] = generateScale({ h, c });
    }

    const brandNotes = [];
    for (const r of roles) {
      // A black primary is a fine brand choice (black buttons); flag white anywhere and black outside the primary.
      if (r.oklch.c < 0.02 && (r.oklch.l > 0.94 || (r.oklch.l < 0.2 && r.role !== 'primary'))) {
        const kind = r.oklch.l > 0.94 ? 'white or near-white' : 'black or near-black';
        brandNotes.push(`Your ${r.role} ${r.hex} is ${kind}. It usually works better as the ${r.oklch.l > 0.94 ? 'Light' : 'Dark'} neutral than as a brand color with its own scale.`);
      }
    }
    for (let i = 0; i < roles.length; i++) for (let j = i + 1; j < roles.length; j++) {
      const a = roles[i], b = roles[j];
      if (a.oklch.c >= 0.045 && b.oklch.c >= 0.045 && hueDist(a.oklch.h, b.oklch.h) < 15) {
        brandNotes.push(`Your ${a.role} and ${b.role} share the same hue (${hueName(a.oklch.h)}), so their scales will look alike. Give them different jobs, for example ${a.role} for actions and ${b.role} for light accents and backgrounds.`);
      }
    }
    const pal = { roles, light, dark, scales, anchors, functional, neutral, brandNotes, steps: STEPS.slice() };
    assess(pal);
    pal.categories = generateCategories(pal, input.categories || {});
    for (const cat of pal.categories) scales[cat.key] = cat.scale;
    return pal;
  }

  // ---------- Category colors (tags, chart series, labels) ----------
  /*
   * opts: { count: 0–16, rotate: degrees added to every hue, c: intensity override,
   *         fromBrand: true → categories 1–3 take the primary/secondary/tertiary hues, the rest fill the largest gaps }
   * Hues are spread evenly around the wheel, starting at the primary hue, all at the same lightness
   * and intensity so no category dominates. The order is chosen so neighbours differ as much as possible.
   */
  function generateCategories(pal, opts) {
    const n = clamp(Math.round(+opts.count || 0), 0, 16);
    if (n < 2) return [];
    const chromatic = pal.roles.filter((r) => r.oklch.c >= 0.045);
    const h0 = (chromatic.length ? chromatic[0].oklch.h : 255) + (+opts.rotate || 0);
    const avgC = chromatic.length ? chromatic.reduce((t, r) => t + r.oklch.c, 0) / chromatic.length : 0.14;
    const suggestedC = +clamp(avgC, 0.11, 0.17).toFixed(3);
    const c = opts.c != null ? +opts.c : suggestedC;
    let hues, seeds = 0, seedRoles = [];
    if (opts.fromBrand && chromatic.length) {
      // Brand hues first (skipping near-duplicates), then keep splitting the widest gap on the wheel.
      hues = [];
      for (const r of chromatic) {
        if (hues.length < n && hues.every((h) => hueDist(h, r.oklch.h) >= 12)) { hues.push(wrap(r.oklch.h + (+opts.rotate || 0))); seedRoles.push(r.role); }
      }
      seeds = hues.length;
      while (hues.length < n) {
        const sorted = hues.slice().sort((a, b) => a - b);
        let gap = -1, at = 0;
        sorted.forEach((h, i) => {
          const next = i + 1 < sorted.length ? sorted[i + 1] : sorted[0] + 360;
          if (next - h > gap) { gap = next - h; at = h; }
        });
        hues.push(wrap(at + gap / 2));
      }
    } else {
      hues = Array.from({ length: n }, (_, i) => wrap(h0 + (i * 360) / n));
    }
    const scales = hues.map((h) => generateScale({ h, c }));
    // Distance between two categories as the least-able viewer sees them (typical vision and 3 color-blindness types).
    const labs = scales.map((sc) => [null, 'protanopia', 'deuteranopia', 'tritanopia'].map((t) => labOf(sc[5].hex, t)));
    const dist = (i, j) => Math.min(...labs[i].map((l, t) => labDist(l, labs[j][t])));
    // Greedy ordering: each next color is as distinct as possible from the previous one,
    // and not too close to the one before that (series 1 and 3 often sit side by side in stacked charts).
    const order = seeds ? Array.from({ length: seeds }, (_, i) => i) : [0];
    const used = new Set(order);
    while (order.length < n) {
      const last = order[order.length - 1], prev = order.length > 1 ? order[order.length - 2] : null;
      let best = -1, score = -1;
      hues.forEach((_, i) => {
        if (used.has(i)) return;
        const sc = Math.min(dist(i, last), prev == null ? 9 : dist(i, prev) * 1.6) + hueDist(hues[i], hues[last]) / 18000;
        if (sc > score) { score = sc; best = i; }
      });
      order.push(best); used.add(best);
    }
    return order.map((idx, i) => {
      const h = hues[idx], notes = [];
      for (const f of Object.values(pal.functional)) {
        if (hueDist(h, f.h) < 18) notes.push({ kind: 'warn', text: `Close to ${f.label.toLowerCase()}: avoid it for statuses, or readers may take it as one.` });
      }
      if (idx < seeds) notes.push({ kind: 'info', text: `From your ${seedRoles[idx]}, at the same intensity as the other categories.` });
      else for (const r of chromatic) {
        if (hueDist(h, r.oklch.h) < 12) notes.push({ kind: 'info', text: `Shares the hue of your ${r.role}: good for brand-led highlights.` });
      }
      return { key: `category-${i + 1}`, name: hueName(h), h, c, suggestedC, scale: scales[idx], notes };
    });
  }

  // ---------- Harmony hints (only for values the user moved away from the suggestion) ----------
  const SEMANTIC = {
    error:   { ranges: [[0, 45], [345, 360]], expect: 'red (about 15–40°)' },
    warning: { ranges: [[46, 100]],           expect: 'amber or orange (about 50–95°)' },
    success: { ranges: [[118, 186]],          expect: 'green or teal (about 125–180°)' },
    info:    { ranges: [[190, 305]],          expect: 'blue, cyan or violet (about 200–300°)' },
  };
  function assess(pal) {
    const keys = Object.keys(FUNCTIONAL);
    const chromatic = pal.roles.filter((r) => r.oklch.c >= 0.045);
    for (const k of keys) {
      const f = pal.functional[k], notes = [];
      if (f.overridden) {
        const name = f.label.toLowerCase();
        if (!SEMANTIC[k].ranges.some(([a, b]) => f.h >= a && f.h <= b)) {
          notes.push(`At ${hueName(f.h)} this may not read as ${name}: people expect ${SEMANTIC[k].expect}.`);
        }
        const ref = f.suggested.c;
        if (f.c > ref * 1.4 && f.c - ref > 0.04) {
          notes.push(`Much more vivid than the rest of your palette, so it will draw more attention than your brand and the other states.`);
        } else if (f.c < ref * 0.65 && ref - f.c > 0.03) {
          notes.push(`Much more muted than the rest of your palette, so it may look washed out${k === 'error' || k === 'warning' ? ' and lose urgency' : ''}.`);
        }
        for (const j of keys) {
          if (j !== k && hueDist(f.h, pal.functional[j].h) < 20) {
            notes.push(`Hard to tell apart from ${pal.functional[j].label.toLowerCase()} (${Math.round(hueDist(f.h, pal.functional[j].h))}° apart). Keep states at least 25° apart.`);
          }
        }
        for (const r of chromatic) {
          if (hueDist(f.h, r.oklch.h) < 15) notes.push(`Very close to your ${r.role} (${r.hex}), so it may be mistaken for brand UI.`);
        }
      }
      f.notes = notes;
    }
    const n = pal.neutral;
    n.notes = n.c > 0.025 ? ['Grays this tinted start to read as a color. For surfaces and text, about 0.02 or less usually works best.'] : [];
  }

  // ---------- Solid fills: buttons, icon chips ----------
  /*
   * Rules (in order):
   * 1. The primary button IS the brand moment: in light mode it always uses the exact primary color.
   *    Its text is white or dark, whichever passes WCAG AA. One of them always does (any color reaches
   *    at least ~4.6:1 with either white or black).
   * 2. In dark mode the exact primary is kept if it stands out against dark surfaces (≥ 3:1, WCAG 1.4.11);
   *    otherwise the nearest lighter shade that does.
   * 3. The primary's text tone ("light" or "dark") is used for every solid fill in that mode, so buttons
   *    never mix label colors. Other colors pick the shade where that text passes AA on fill and hover.
   * text: 'auto' (default, follow the primary) | 'light' | 'dark' — a forced tone for the whole mode.
   */
  function solidRoles(pal, mode, text) {
    const LIGHT = '#ffffff';
    let DARK = pal.scales.neutral[10].hex;
    const surface = mode === 'dark' ? pal.scales.neutral[9].hex : '#ffffff';
    const forced = text === 'light' || text === 'dark' ? text : null;
    const out = {};

    // --- Primary first: it decides the tone ---
    const ps = pal.scales.primary, pa = ps.findIndex((s) => s.anchor);
    let pi = pa;
    if (mode === 'dark') {
      while (pi > 0 && contrast(ps[pi].hex, surface) < 3) pi--;
    }
    const pHex = ps[pi].hex;
    // Near-black dark text can fall just short on mid-tones; pure black always works there.
    if (contrast(pHex, DARK) < 4.5 && contrast(pHex, LIGHT) < 4.5) DARK = '#000000';
    const autoTone = contrast(pHex, LIGHT) >= 4.5 ? 'light' : 'dark';
    const tone = forced || autoTone;
    const txtOf = (t) => (t === 'light' ? LIGHT : DARK);
    // Hover darkens in light mode and lightens in dark mode, as long as the text still passes AA;
    // otherwise it goes the other way; at worst it stays put.
    const hoverDir = mode === 'light' ? 1 : -1;
    const hoverOf = (sc, i, txt) => {
      const ok = (j) => j >= 0 && j < sc.length && contrast(sc[j].hex, txt) >= 4.5;
      return ok(i + hoverDir) ? i + hoverDir : ok(i - hoverDir) ? i - hoverDir : i;
    };

    const pickFor = (sc, start, t) => {
      // Search away from the text color for the first shade that carries it.
      const txt = txtOf(t), dir = t === 'light' ? 1 : -1;
      for (let i = start; i >= 0 && i < sc.length; i += dir) {
        if (contrast(sc[i].hex, txt) >= 4.5) return { i, h: hoverOf(sc, i, txt), txt, t };
      }
      return null;
    };
    const row = (k, sc, r, note) => ({
      fill: sc[r.i].hex, fillStep: sc[r.i].step, hover: sc[r.h].hex, hoverStep: sc[r.h].step, text: r.txt, textTone: r.t,
      ratio: +contrast(sc[r.i].hex, r.txt).toFixed(2), brandKept: sc[r.i].anchor === true, note,
    });

    {
      let r, note = null;
      if (contrast(pHex, txtOf(tone)) >= 4.5) {
        r = { i: pi, h: hoverOf(ps, pi, txtOf(tone)), txt: txtOf(tone), t: tone };
      } else {
        // Only when a tone is forced that the brand color can't carry.
        r = pickFor(ps, pi, tone);
        note = `Your primary ${ps[pa].hex} has ${contrast(ps[pa].hex, txtOf(tone)).toFixed(1)}:1 with ${tone === 'light' ? 'white' : 'dark'} text, so with this setting primary buttons use primary-${ps[r.i].step}. Switch button text to Auto to keep the exact brand color.`;
      }
      if (mode === 'dark' && pi !== pa && !note) {
        note = `Your primary ${ps[pa].hex} is too dark to stand out on dark surfaces, so dark mode uses primary-${ps[pi].step} for buttons.`;
      }
      out.primary = row('primary', ps, r, note);
    }

    // --- Everything else follows the tone ---
    for (const k of ['secondary', 'tertiary', 'error', 'warning', 'success', 'info']) {
      const sc = pal.scales[k];
      if (!sc) continue;
      const a = sc.findIndex((s) => s.anchor);
      const start = a >= 0 ? a : mode === 'light' ? (tone === 'light' ? 6 : 5) : (tone === 'light' ? 4 : 4);
      const r = pickFor(sc, start, tone) || pickFor(sc, start, tone === 'light' ? 'dark' : 'light');
      let note = null;
      if (r.t !== tone) note = `No ${k} shade carries ${tone === 'light' ? 'white' : 'dark'} text, so this one uses ${r.t === 'light' ? 'white' : 'dark'} text.`;
      out[k] = row(k, sc, r, note);
    }
    out._tone = { tone, auto: !forced, autoTone };
    return out;
  }

  // ---------- Overlays ----------
  // Composite a color at some opacity over a background, the way CSS does (sRGB, gamma space).
  // Dark-mode tinted surfaces use this (like GitHub Primer): 10–15% of the 500 step over the surface.
  function overlay(fg, bg, a) {
    const f = hexToRgb(fg), b = hexToRgb(bg);
    return rgbToHex(f.map((v, i) => v * a + b[i] * (1 - a)));
  }

  // ---------- Color vision deficiency ----------
  // Machado et al. (2009) simulation matrices, severity 1.0, applied in linear sRGB.
  const CVD = {
    protanopia:   [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
    deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
    tritanopia:   [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
  };
  function labOf(hex, type) {
    let rgb = hexToRgb(hex).map(toLin);
    if (type) rgb = CVD[type].map((r) => clamp(r[0] * rgb[0] + r[1] * rgb[1] + r[2] * rgb[2], 0, 1));
    return linToOklab(rgb);
  }
  const labDist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  /*
   * How far apart the state colors stay (as solid fills) for each type of color vision.
   * OKLab distance: ≥ 0.10 distinct, 0.05–0.10 similar, < 0.05 hard to tell apart.
   */
  function cvdReport(pal, mode, text) {
    const so = solidRoles(pal, mode || 'light', text);
    const pairs = [['error', 'success'], ['error', 'warning'], ['warning', 'success'], ['success', 'info'], ['error', 'primary']];
    return pairs.filter(([a, b]) => so[a] && so[b]).map(([a, b]) => {
      const res = { normal: labDist(labOf(so[a].fill), labOf(so[b].fill)) };
      for (const t of Object.keys(CVD)) res[t] = labDist(labOf(so[a].fill, t), labOf(so[b].fill, t));
      const worstType = Object.keys(CVD).reduce((w, t) => (res[t] < res[w] ? t : w), 'protanopia');
      const worst = res[worstType];
      const status = worst >= 0.1 ? 'distinct' : worst >= 0.05 ? 'similar' : 'hard';
      return { a, b, fills: [so[a].fill, so[b].fill], distances: res, worstType, worst: +worst.toFixed(3), status };
    });
  }

  // ---------- Exports ----------
  const fmtOklch = (o) => `oklch(${(o.l * 100).toFixed(1)}% ${o.c.toFixed(4)} ${o.h.toFixed(1)})`;
  const ORDER = ['primary', 'secondary', 'tertiary', 'neutral', 'error', 'warning', 'success', 'info'];
  const orderedKeys = (p) => ORDER.filter((k) => p.scales[k]).concat((p.categories || []).map((c) => c.key));

  function toDTCG(p) {
    const color = {};
    for (const k of orderedKeys(p)) {
      const group = { $type: 'color' };
      for (const s of p.scales[k]) {
        const t = { $value: s.hex };
        const cat = (p.categories || []).find((x) => x.key === k);
        if (cat && s.step === 500) t.$description = `Category: ${cat.name}`;
        if (s.anchor) t.$description = s.anchorLabel === 'light' || s.anchorLabel === 'dark' ? `Brand ${s.anchorLabel} (exact)` : 'Brand color (exact)';
        group[String(s.step)] = t;
      }
      color[k] = group;
    }
    return JSON.stringify({ color }, null, 2);
  }
  function toCSS(p) {
    const lines = [':root {'];
    for (const k of orderedKeys(p)) {
      lines.push(`  /* ${k} */`);
      for (const s of p.scales[k]) lines.push(`  --color-${k}-${s.step}: ${s.hex};${s.anchor ? ' /* brand */' : ''}`);
    }
    lines.push('}');
    return lines.join('\n');
  }
  function toTailwind(p) {
    const lines = ['@theme {'];
    for (const k of orderedKeys(p)) {
      for (const s of p.scales[k]) lines.push(`  --color-${k}-${s.step}: ${s.anchor ? s.hex : fmtOklch(s.oklch)};`);
      lines.push('');
    }
    if (lines[lines.length - 1] === '') lines.pop();
    lines.push('}');
    return lines.join('\n');
  }
  // A compact line the user can paste back to Claude to reproduce their tuned palette.
  function toSettings(p, buttonText) {
    const parts = p.roles.map((r) => `${r.role} ${r.hex}`);
    if (p.light) parts.push(`light ${p.light}`);
    if (p.dark) parts.push(`dark ${p.dark}`);
    for (const k of Object.keys(p.functional)) parts.push(`${k} h=${Math.round(p.functional[k].h)} c=${p.functional[k].c.toFixed(3)}`);
    parts.push(`neutral c=${p.neutral.c.toFixed(3)} hue-from=${p.neutral.hueFrom}`);
    if (p.categories && p.categories.length) parts.push(`categories ${p.categories.length} c=${p.categories[0].c.toFixed(3)}`);
    if (buttonText) parts.push(`button text: light mode ${buttonText.light}, dark mode ${buttonText.dark}`);
    return parts.join('; ');
  }

  return {
    STEPS, FUNCTIONAL, CVD, overlay, lTargetsFor, buildPalette, generateCategories, labOf: (hex, t) => labOf(hex, t), labDist, generateScale, solidRoles, cvdReport, suggestFunctional, hexToOklch, oklchToHex,
    normalizeHex, contrast, hueName, fmtOklch, toDTCG, toCSS, toTailwind, toSettings,
  };
});
