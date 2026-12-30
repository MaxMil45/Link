# Roadmap

Focused engineering backlog tied to concrete gaps in the current codebase.

## Now (High Priority)

1. **Reconcile theme tokens with the portfolio stylesheet**
   - *Gap:* `src/lib/palette.ts` and `src/layouts/Portfolio.astro` generate and inline `--bg`, `--surface`, `--text`, `--accent`, etc. for both dark and light themes, and `README.md` documents `theme.seed` / `theme.mode`. However, `src/layouts/Portfolio.astro` hardcodes `data-theme="dark"` and `src/styles/portfolio.css` uses hardcoded `--ground`, `--ink`, `--glow`, and `--bronze` variables instead of reading the generated tokens.
   - *Action:* Either wire `portfolio.css` and `Portfolio.astro` to consume the generated tokens (and honour `config.theme.mode`), or remove the unused token injection and update `README.md` so configuration matches behaviour.

2. **Run browser verification in CI**
   - *Gap:* `.github/workflows/check.yml` runs unit tests, `astro check`, and `astro build`, while `tools/assets/verify.mjs` (stills fallback, no-WebGL anchor landing, keyboard map focus, mobile overflow, console errors) is manual-only.
   - *Action:* Add a headless browser smoke job (using `verify.mjs` against `astro preview`) on PRs touching `src/scene/`, `src/pages/`, or `src/styles/`.

## Next (Medium Priority)

3. **Reduce 3D bundle size and initial transfer cost**
   - *Gap:* `astro build` currently warns on >500 kB minified JS chunks for the Three.js + postprocessing bundle, and exhibit datasets (`src/assets/scene/stockfish-lines.json`, `src/assets/scene/whydunit-recording.json`) load eagerly with the scene bundle.
   - *Action:* Split heavy exhibit data and Three.js vendor chunks via Vite `manualChunks` / dynamic imports so arrival renders faster and exhibit payloads load progressively.

4. **WebGL recovery and explicit stills toggle**
   - *Gap:* `src/scene/boot.ts` cleanly disposes and falls back to stills on `webglcontextlost`, but does not recover on `webglcontextrestored`, and visitors on slow or battery-constrained laptops have no UI control to switch between live 3D and stills without changing OS reduced-motion settings or `?quality=`.
   - *Action:* Support optional recovery on `webglcontextrestored` and add a subtle, persistent stills/3D toggle in the header or map area.

5. **Match Open Graph typography to the site**
   - *Gap:* `src/pages/og.png.ts` renders the social preview overlay with system `Arial, Helvetica, sans-serif` instead of the site's bundled `Archivo Variable` font.
   - *Action:* Embed or rasterise the bundled Archivo font during `og.png` generation so social cards match the page's visual identity.

## Later (Content & Polish)

6. **Merge or graduate the `draft/result-panel` experiment**
   - *Gap:* Local branch `draft/result-panel` (`24df42d`) prototypes a structured decision/result/limit panel for Whydunit above the project index, currently 10 commits behind `main`.
   - *Action:* Once `feat/rendering` lands on `main`, decide whether to generalise the result-panel pattern across featured projects or archive the draft branch.

7. **Automated performance budgets with `tools/assets/fps.mjs`**
   - *Gap:* `fps.mjs` measures stop and in-flight p95 frame times and adaptive DPR across hardware profiles, but there is no recorded baseline per quality tier.
   - *Action:* Capture a short baseline table (high/medium/low, desktop & phone) after major rendering changes to guard against regressions.

## Completed

- **Eliminate duplicated exhibit ordering and hardcoded counts** — Added a single-source exhibit registry (`src/scene/exhibits/registry.ts` + keyed `EXHIBIT_REGISTRY` / `resolveExhibits` in `src/scene/exhibits/index.ts`), derived `COUNT`, `G.power` sizing, floor shader spokes, and camera stops from the registry and active DOM exhibit order (`data-exhibit`), validated `tessera.yml` project IDs against registered exhibits in `src/lib/config.ts`, updated `tools/assets/capture.mjs` to read stop order from the page, and added registry/config tests.
