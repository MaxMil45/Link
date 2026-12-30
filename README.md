# Link

My portfolio, built as one real-time 3D scene. Scroll, and the camera flies past seven of my projects, each with its own exhibit.

**[Open the page](https://maxmil45.github.io/Link/)**

[![The start of the page: my name beside a marble head, cut open to show circuit boards inside, standing on a dark sea](docs/page.jpg)](https://maxmil45.github.io/Link/)

You can also use the code for your own page. All of the text lives in one file.

- **One continuous world** in Three.js, with real simulations: Stockfish's own search lines, live Kalman filters, Whydunit's recorded experiments and a camera feed rendered from inside the scene.
- **Real HTML on top.** Every name, sentence and link works with a keyboard, a screen reader or no JavaScript.
- **Stills** stand in while the scene loads, without WebGL, and when reduced motion is on.
- **Live tiles** below the scene: a GitHub contribution graph, repo stats and Lichess ratings, refreshed daily at build time.

The page is a static [Astro](https://astro.build) site on GitHub Pages.

## Quick start

You need [Node.js](https://nodejs.org) 24, the version the checks use.

```bash
git clone https://github.com/MaxMil45/Link.git
cd Link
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
bio: One line about you.

projects:                      # one per exhibit, in the order they stand
  - id: knightforge            # must match the exhibit's id
    title: KnightForge
    summary: One plain sentence.
    tech: [TypeScript, React]
    status: Live
    url: https://example.com   # leave out for private projects
    link: Open KnightForge     # text of the link
    control: Search the next position   # text of the exhibit's button
    scene: What the exhibit shows, for people who cannot see it.

more:                          # listed in the index only, with no exhibit
  - title: Another project
    summary: One plain sentence.
    tech: [Python]
    url: https://example.com
    link: Read the source

contact:                       # the end of the page; leave out to hide it
  title: Get in touch
  text: One line above your address.
  email: you@example.com
  linkedin: https://www.linkedin.com/in/your-name   # optional

tiles:                         # below the project index
  - type: link
    size: 2x1                  # 1x1 (default) | 2x1 | 2x2 | 4x1
    title: My best project
    description: What it does, in one line.
    url: https://example.com
```

### Tile types

| Type | Fields | Shows |
|---|---|---|
| `link` | `title`, `url`, `description?` | Title, description |
| `social` | `network`, `url` | Network name, your handle |
| `github-repo` | `repo` (`owner/name`) | Name, description, stars, language, last update |
| `github-graph` | `user` | Contribution graph for the last year |
| `lichess` | `user` | Bullet, blitz, rapid and classical ratings |
| `note` | `text` | A short line in display type |

Every tile also accepts `size`, and `from` / `until` dates to schedule it.
Link and social URLs must use `http`, `https` or `mailto`. If both schedule dates are set, `from` must be on or before `until`.

## Deploy to GitHub Pages

1. Push this repo to GitHub.
2. Go to **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Push to `main`. The workflow tests, type-checks, builds and deploys, then does the same every day at 06:00 UTC to refresh live tiles.

For a custom domain, add it in **Settings → Pages**.

## Colours

`theme.seed` in `tessera.yml` sets the page's colours. Without one, they are picked from the avatar picture when the site is built. Text and accent colours are then adjusted until they reach 4.5:1 contrast. The code is in [`src/lib/palette.ts`](./src/lib/palette.ts).

## The scene

| File | Does |
|---|---|
| `src/scene/boot.ts` | Connects scroll, buttons and the map to the scene; falls back to stills |
| `src/scene/stage.ts` | Renderer, frame loop, quality tiers, which exhibit is awake |
| `src/scene/director.ts` | The camera's route |
| `src/scene/world.ts` | Sea, floor channels, reflections, lights |
| `src/scene/sky.ts` | Aurora, stars and drifting dust |
| `src/scene/post.ts` | Contact shade and light rays, added after the scene is drawn |
| `src/scene/bake.ts` | Joins still shapes so there is less to draw |
| `src/scene/figure.ts` | The figure at the centre |
| `src/scene/materials.ts` | Marble, circuit boards, metal, haze and light |
| `src/scene/exhibits/` | One file per project, plus shared building blocks in `kit.ts` |

Add `?quality=high`, `medium` or `low` to the address to force a quality tier. Otherwise it is picked from the device, and contact shade, then resolution, then reflections are lowered if frames run long, and come back once there is time to spare. Drawing stops when the scene is off screen.

### Assets

Models and recordings are in `src/assets/scene/`, made by the scripts in `tools/assets/` (`cut.py` slices the sculptures, `pack.mjs` compresses, `horse.mjs` makes the light knight for the small chess pieces). Sources and licences are in [`CREDITS.md`](./CREDITS.md).

After changing the scene, renew the stills and the social image:

```bash
cd tools/assets && npm install && cd ../..
npm run build && npm run preview          # leave running
node tools/assets/capture.mjs             # in another terminal
node tools/assets/verify.mjs http://localhost:4321/   # checks the built page
node tools/assets/fps.mjs http://localhost:4321/      # measures frame rates
```

## Project structure

```
tessera.yml              the page's text
src/lib/config.ts        YAML loading and validation (Zod)
src/lib/palette.ts       photo → seed → colour tokens
src/lib/live.ts          GitHub and Lichess data, fetched at build time
src/lib/build.ts         assembles the page data
src/scene/               the 3D scene
src/assets/              models, textures and stills
src/pages/index.astro    the page
src/pages/og.png.ts      social preview: the scene with the name over it
src/pages/404.astro      custom 404 page
src/styles/portfolio.css the page and the 404
tools/assets/            asset and screenshot scripts, not part of the build
```

## Licence

MIT for the code. Third-party assets keep their own terms; see [`CREDITS.md`](./CREDITS.md).
