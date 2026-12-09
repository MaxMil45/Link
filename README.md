# Tessera aka Linktree

**A link-in-bio page that designs itself from your photo.**

Tessera turns one YAML file into a fast, good-looking bento-grid page. It reads the colours in your avatar and builds a full light and dark theme from them, with every text colour checked for WCAG AA contrast. Tiles can show live data, like your latest repo stats, your GitHub contribution graph or your Lichess rating, refreshed daily.

It's static, free, and yours: no account, no subscription, no "made with" badge you have to pay to remove. Fork it, edit one file, and GitHub Pages hosts it.

## Features

- **Theme from a photo**: palette extracted in OKLCH, so generated themes look even whatever the photo. Or use the [theme builder](#theme-builder) to pick a theme from any image.
- **Bento grid** with 1×1, 2×1, 2×2 and full-width tiles that reflow on mobile.
- **Live tiles**: GitHub repo (stars, language, last update), contribution graph, Lichess ratings.
- **Scheduled tiles** that only appear between two dates.
- **Light and dark mode**, following the visitor's system setting, with a toggle.
- **Social sharing previews** with a generated Open Graph and Twitter image.
- **Accessible by default**: contrast-checked colours, keyboard focus states, reduced-motion support.
- **Private by default**: favicons are fetched at build time, so visitors' browsers never call a third party.

## Quick start

```bash
npm install
npm run dev        # http://localhost:4321
npm test           # Run config and palette tests
npm run check      # Type-check Astro & TypeScript files
npm run build      # Build static site into dist/
npm run preview    # Preview the built site locally
```

Live GitHub tiles work without a token, but the contribution graph needs one. Locally, if you use the GitHub CLI:

```bash
GITHUB_TOKEN=$(gh auth token) npm run dev
```

Without a token, those tiles fall back to plain links. A build never fails because an API is unreachable.

## Configure

Everything lives in [`tessera.yml`](./tessera.yml).

```yaml
name: Your Name
bio: One or two lines about you.
avatar: github:your-username   # or ./photo.jpg, or an https:// URL

theme:
  mode: auto                   # auto | dark | light
  # seed: "#7c6cf0"            # optional: from the theme builder
  # seed2: "#2fb3a3"

tiles:
  - type: link
    size: 2x2                  # 1x1 (default) | 2x1 | 2x2 | 4x1
    title: My best project
    description: What it does, in one line.
    url: https://example.com
```

### Tile types

| Type | Fields | Shows |
|---|---|---|
| `link` | `title`, `url`, `description?` | Favicon, title, description |
| `social` | `network`, `url` | Favicon, network name, your handle |
| `github-repo` | `repo` (`owner/name`) | Name, description, stars, language, last update |
| `github-graph` | `user` | Contribution graph for the last year |
| `lichess` | `user` | Bullet, blitz, rapid and classical ratings |
| `note` | `text` | A short line in display type |

Every tile also accepts `size`, and `from` / `until` dates to schedule it.
Link and social URLs must use `http`, `https` or `mailto`. If both schedule dates are set, `from` must be on or before `until`.

## Theme builder

Run the site and open `/builder`. Drop in any photo; the page re-themes itself live and gives you a `seed` to paste into `tessera.yml`. It runs entirely in the browser, so nothing is uploaded.

## Deploy to GitHub Pages

1. Push this repo to GitHub.
2. Go to **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Push to `main`. The workflow builds and deploys, then rebuilds every day at 06:00 UTC to refresh live tiles.

For a custom domain, add it in **Settings → Pages**.

## How the theme is generated

1. The avatar is shrunk to 64×64 and each pixel is converted to OKLCH.
2. Near-black, near-white and grey pixels are ignored; the rest are binned by hue and weighted by how vivid they are.
3. The strongest hue becomes the accent, and the strongest hue at least 50° away becomes the second accent.
4. Backgrounds, surfaces and text are built at fixed lightness steps from those hues.
5. Muted text and accents are nudged lighter or darker until they reach 4.5:1 contrast against every surface.

The code is in [`src/lib/palette.ts`](./src/lib/palette.ts). It has no Node or browser dependencies, so the build and the theme builder share it.

## Project structure

```
tessera.yml              your page
src/lib/config.ts        YAML loading and validation (Zod)
src/lib/palette.ts       photo → seed → colour tokens
src/lib/live.ts          GitHub and Lichess data, fetched at build time
src/lib/build.ts         assembles the page data
src/components/Tile.astro
src/pages/index.astro    the page
src/pages/builder.astro  theme builder
src/pages/og.png.ts      generated social preview image
src/pages/404.astro      custom 404 fallback page
src/styles/global.css    design system
public/robots.txt        search crawler rules
```

## Roadmap

- [ ] QR code tile and share sheet
- [ ] Privacy-friendly analytics (GoatCounter)
- [ ] More live tiles: latest blog post, Spotify, LeetCode
- [ ] Theme presets gallery

## Licence

MIT
