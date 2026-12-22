# Brandon: put your brand on your UI

Most brand guidelines give you two or three colors. A product needs forty: error, warning, success and info states, neutrals for text and surfaces, tints for alerts and badges, colors for tags and charts, and all of it in light and dark mode.

**Brandon turns your brand colors into a complete, accessible UI color system**, and explains every choice it makes.

**[Try it in your browser →](https://milen-gal.github.io/brandon/)**

![Brandon web tool](docs/screenshot.png)

## What you get

- **Functional colors tuned to your brand.** Error, warning, success and info start from the hues people expect, then shift away from your brand colors when they'd clash (a blue brand gets a cyan info, a red brand gets a clearly different error) and match your palette's intensity. Each suggestion comes with the reason.
- **50–950 scales for every color**, built in OKLCH so steps look even. Your brand colors are kept exactly, at the step where they naturally sit.
- **Accessible buttons by default.** Your primary button is always your exact primary color, with white or dark text, whichever passes WCAG AA. Every other solid button follows the same text color, so labels never mix.
- **Neutrals with a hint of your brand**, almost pure gray in light mode, gently tinted in dark mode.
- **Category colors** for tags, labels and chart series, spread evenly from your brand, ordered so neighbors stay distinct, also for color-blind readers.
- **A color-vision check**: simulate protanopia, deuteranopia, tritanopia and grayscale, and see which states become hard to tell apart.
- **Friendly hints** when an adjustment drifts away from the palette ("this may not read as success", "hard to tell apart from warning").
- **Tokens to take with you**: Tailwind v4 `@theme`, CSS variables, and W3C design tokens (DTCG JSON, imports into Tokens Studio for Figma).

## Use it

### In your browser

Open **[milen-gal.github.io/brandon](https://milen-gal.github.io/brandon/)**, type your brand colors, adjust, and copy or download the tokens. Nothing to install, nothing leaves your browser.

### With Claude

Brandon is also a Claude skill. Claude runs the engine, explains the suggestions in plain words, applies changes you describe ("make the error a bit warmer") and hands you the files.

- **Claude app (web and desktop):** download `brandon.skill` from the [latest release](https://github.com/milen-gal/brandon/releases), then on the **Plugins** page choose **Add › Upload plugin**. Code execution needs to be on; on Team and Enterprise plans an admin has to allow skills.
- **Claude Code:** clone it into your skills folder:

  ```bash
  git clone https://github.com/milen-gal/brandon ~/.claude/skills/brandon
  ```

  Or into `.claude/skills/brandon` inside a project to share it with your team. Then ask: *"Generate our color tokens from #1F3A5F and #E85D3F and write them into globals.css."*

### From the command line

Requires Node 18 or later. No dependencies.

```bash
npx brandon-ui --primary "#1F3A5F" --secondary "#E85D3F" --tertiary "#F2C14E"
```

This writes `preview.html`, `tokens.json`, `tokens.css`, `tailwind-theme.css` and `summary.json` to `./brandon-tokens`. Run `npx brandon-ui --help` for all options (category colors, button text, adjustments).

## How it decides

- **Color space:** everything is calculated in OKLCH, so equal steps look equal. Colors that don't fit on screens keep their lightness and hue and only lose saturation.
- **Scales:** lightness per step depends on the hue, following Tailwind v4's palette, so ambers and limes stay bright instead of turning muddy. Saturation peaks around 500 and tapers toward both ends.
- **Brand first:** brand colors are never changed. The scale bends smoothly around them.
- **Buttons:** the primary is always the exact brand color in light mode. In dark mode it's kept if it stands out against dark surfaces (3:1), otherwise the nearest lighter shade. All solid buttons share one text color per mode and pass WCAG AA (4.5:1) on both rest and hover.
- **Dark mode surfaces:** tinted backgrounds (alerts, badges, tags) use the 500 step at low opacity over the surface, as GitHub Primer does, instead of heavy opaque shades.
- **Color vision:** simulations use the Machado et al. (2009) matrices; differences are measured in OKLab.

## Use the engine in your own code

```js
const Brandon = require('brandon-ui');

const palette = Brandon.buildPalette({
  brand: { primary: '#1F3A5F', secondary: '#E85D3F' },
  categories: { count: 8 },
});

palette.scales.error;        // [{ step: 50, hex: '#fef1f2', ... }, ...]
palette.functional.info;     // { h, c, reason, notes, ... }
Brandon.toTailwind(palette); // '@theme { ... }'
Brandon.solidRoles(palette, 'dark'); // button fills and text per color
```

## Roadmap

- **Brandon for shadcn/ui:** a complete, ready-to-install shadcn theme, with light and dark semantic tokens, charts, sidebar and focus rings.
- Figma variables export.
- AI-ready rules so Claude Code and Cursor build new screens on brand.

## Support

Brandon is free and open source. If it saved you time, you can [buy me a coffee](https://ko-fi.com/YOUR-KOFI-NAME). Thank you!

Made by [Milen Galabov](https://milengalabov.com), designer of brands, products and the design infrastructure between them. If your team needs help turning a brand into a design system that both people and AI tools can build with, [get in touch](https://milengalabov.com).

## Credits and license

MIT © 2026 Milen Galabov. See [LICENSE](LICENSE).

Lightness targets are derived from the default palette of [Tailwind CSS](https://tailwindcss.com) v4 (MIT, © Tailwind Labs). Color-vision simulation uses the matrices from Machado, Oliveira and Fernandes (2009). Dark-mode tinting follows the approach of [GitHub Primer](https://primer.style). Benchmarks also included [Radix Colors](https://www.radix-ui.com/colors).
