---
name: brandon
description: Brandon turns 1–3 brand hex colors into a full design-system color palette — brand-tuned error, warning, success, info and neutral colors, category colors and 50–950 scales — with an interactive preview and exportable tokens (DTCG JSON, CSS variables, Tailwind v4). Use when someone gives brand colors and wants functional colors, color scales, color tokens or a UI color system.
---

# Brandon: put your brand on your UI

Turns a company's brand colors into the primitive color tokens a design system needs. Claude makes the judgment calls and explains them; a bundled script does all the color math in OKLCH, so every shade is perceptually even, in sRGB gamut and reproducible.

**Never invent or hand-edit hex values.** Every value comes from `scripts/generate.js`.

## 1. Collect the brand colors

You need at least a **primary** hex. Optional: **secondary**, **tertiary**, a brand **light** neutral (off-white) and **dark** neutral (near-black). If the user gives colors as names, RGB or HSL, convert to hex; if they give a brand name only, ask for the hex codes rather than guessing.

If the user needs colors for categories (tags, labels, chart series, calendars, map layers), add `--categories N` (6–12 typical). Ask how many categories they have if it's unclear.

## 2. Generate

```bash
node <skill-dir>/scripts/generate.js --primary "#1F3A5F" --secondary "#E85D3F" --tertiary "#F2C14E" \
  [--light "#F7F5F0"] [--dark "#111418"] [--name "Acme"] --out ./brandon-tokens
```

It prints a JSON summary and writes to `--out`:

| File | What it is |
|---|---|
| `preview.html` | Self-contained interactive page: brand inputs, functional color cards with hue/intensity sliders, all scales with WCAG contrast, light and dark UI preview, token export with Copy buttons |
| `tokens.json` | W3C Design Tokens (DTCG) — imports into Tokens Studio for Figma |
| `tokens.css` | `--color-{name}-{step}` CSS variables (hex) |
| `tailwind-theme.css` | Tailwind v4 `@theme` block (OKLCH) — also the base for shadcn/ui projects |
| `summary.json` | Suggestions, reasoning and a settings line |

## 3. Present the suggestions

Show the user `preview.html` (publish it as an artifact if an artifact tool is available, otherwise send the file). In your reply, summarise in a few lines:
- the functional colors and **why** each was chosen (use each `reason` from the summary — e.g. info moved to cyan because the primary is blue);
- any `flag: "close-to-brand"` — explain the risk plainly and suggest pairing states with icons and labels;
- which step each brand color landed on (`anchoredAt`) — brand colors are kept exactly, at the step whose lightness matches.

- any `brandNotes` (e.g. white entered as a brand color, or two brand colors with the same hue);
- the `colorVision` result: which state pairs become hard to tell apart for color-blind users (red/green under deuteranopia almost always is). Recommend icons and text on every state and point to the page's color-vision simulator. Don't present it as a defect of the palette: it's the reason WCAG forbids color as the only signal.

Then ask them to approve or adjust.

- if categories were generated: list them by name, point out any `notes` (hues close to a status color shouldn't be used for statuses), and recommend direct labels in charts.

## 4. Adjust

The user can adjust in the page itself (sliders update everything live) and copy tokens directly — or press **Copy settings for Claude** and paste the line back. Re-run with overrides:

```bash
--error-hue 20 --error-chroma 0.18      # same flags for warning, success, info
--neutral-tint 0.008                    # 0 = pure gray, ~0.02 = clearly tinted
--neutral-hue-from secondary            # primary | secondary | tertiary | none
```

```bash
--categories 8                          # category colors; 0 or omit = off
--categories-rotate 15                  # rotate all category hues (degrees)
--categories-chroma 0.12                # category intensity (default follows the brand, 0.11–0.17)
--categories-from-brand                 # categories 1–3 take the primary/secondary/tertiary hues, the rest fill the gaps
--light-mode-text auto|light|dark       # text on solid buttons in light mode (auto = follow the primary)
--dark-mode-text auto|light|dark        # same for dark mode
```

When the user adjusts a color, the summary's `hints` (and the page's "Heads-up" notes) say if it drifts from the palette: hue outside what people expect for that state, much more vivid or muted than the rest, too close to another state, or too close to a brand color. Pass these on as advice, never as a block: the user decides.

Hue is OKLCH degrees (red ≈ 25, amber ≈ 72, green ≈ 150, cyan ≈ 215, blue ≈ 255, violet ≈ 292). Chroma (intensity) sensible range: 0.10–0.22. Translate plain requests: "warmer error" → lower hue a few degrees; "calmer success" → lower chroma by ~0.02–0.03.

## 5. Deliver

Once approved, deliver the token files the user wants (default: `tokens.json` + `tailwind-theme.css`) and mention that these are **primitive** tokens; the next step is mapping them to semantic tokens (e.g. `background`, `primary`, `destructive`, `border`, `ring` for shadcn/ui) for light and dark mode.

## How the engine decides (for explaining choices)

- **Color space:** OKLCH, so equal steps look equal and hue stays stable across a ramp. Out-of-gamut colors keep lightness and hue and lose only chroma.
- **Scales:** 11 steps (50–950). Lightness targets depend on hue, interpolated from Tailwind v4's 17 color families (warm hues like amber and lime get lighter mid-steps than blue, so they don't turn muddy). Chroma follows Tailwind's average falloff: it peaks around 500 and tapers toward both ends, a little faster on the dark end. Each brand color is placed exactly at its nearest-lightness step and neighbouring steps bend smoothly around it. Ambers and yellows drift slightly toward orange as they darken, to avoid olive.
- **Functional colors:** start from classic hues (error red, warning amber, success green, info blue). If a brand color sits within ~28° of one, it shifts to the edge of its range or to an alternative (info → cyan or violet, success → teal) — whichever is furthest from all brand hues. Without a conflict it is nudged ≤5° toward the nearest brand hue for cohesion. Intensity follows the brand's average chroma, with a minimum per state so it still signals (error keeps the most).
- **Solid buttons and icon chips (`solidButtons` in the summary):** the primary button is the brand moment, so in light mode it always uses the **exact primary**, with white or dark text, whichever passes WCAG AA (one always does: every color reaches ~4.6:1 with either white or black). The primary's text tone then applies to **every solid fill in that mode**, so labels never mix: a light primary (e.g. lime) means dark text on all solid buttons, and the functional fills move to lighter shades to match. In dark mode the exact primary is kept if it stands out against dark surfaces (≥ 3:1, WCAG 1.4.11), otherwise the nearest lighter shade. Hover darkens in light mode and lightens in dark mode while the text still passes AA, otherwise it goes the other way. `--light-mode-text` / `--dark-mode-text` (`auto` default, `light`, `dark`) force a tone; if the primary can't carry a forced tone, a note explains which shade buttons use instead.
- **Secondary and tertiary** are treated as accent colors, not button colors: the preview shows them on a customer-story card and a highlight banner, plus badges. Their `solidButtons` entries exist for teams that do need them. For a sub-brand (e.g. a community edition in the secondary color), run the generator again with that color as primary.
- **Category colors:** N hues spread evenly around the OKLCH wheel, starting at the primary hue (or, with `--categories-from-brand`, starting with all brand hues and filling the widest gaps), all at the same lightness and intensity so no series dominates. Each gets a full 50–950 scale and exports as `category-1…N`. Order is chosen greedily so each color is as different as possible from the previous one (and the one before) as seen by typical and color-blind viewers. Notes flag hues close to a status color or sharing a brand hue. Use 500 for chart series in light mode and 400 in dark mode, and 100/800 (light) or 950/200 (dark) for tags.
- **Color vision:** `cvdReport` simulates protanopia, deuteranopia and tritanopia (Machado et al. 2009, linear sRGB) on the solid state fills and measures OKLab distance: ≥ 0.10 distinct, 0.05–0.10 similar, < 0.05 hard to tell apart. The page's simulator applies the same matrices to the preview and scales.
- **Edge cases:** pastel and neon brand colors keep their chroma toward the scale's peak, so they don't stand out of their own ramp. A black, white or gray primary gives pure-gray neutrals. White as a brand color, black outside the primary, and two brand colors sharing a hue each produce a brand note.
- **Dark-mode tinted surfaces** (alerts, badges, tags, accent cards) are not opaque 950 steps: they are the 500 step at low opacity over the dark surface, as GitHub Primer does: about 12% for backgrounds, 35–40% for borders, with text from the 100–300 steps. `overlay(fg, bg, alpha)` computes the resulting hex. In code and in the shadcn layer, use the same idea as `oklch(... / 12%)` or `color-mix()`.
- **Neutrals:** gray ramp with a faint tint of the primary hue that rises toward the dark end (almost pure gray for light surfaces, noticeably branded for dark ones, like Tailwind's slate) (or pure gray if the primary is near-gray). Brand light/dark neutrals are anchored exactly.
