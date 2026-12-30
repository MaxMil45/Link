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

## Readiness review · 30 December 2026

**7.5/10** across core usefulness (2.5/3), reliability evidence (2/3), ease of use (1.5/2) and release readiness (1.5/2).

The 3D exhibits have a still-image fallback. The current build checks can pass even when a visitor cannot reach a project link.

- [ ] Extend items 2 and 4 with a direct-link test for every exhibit. Load each anchor with WebGL disabled and again with reduced motion. Use the keyboard to open the intended project.
- [ ] Run the check on the built site at phone and desktop widths in CI. Fail on a mismatched destination, hidden focus or horizontal overflow and attach the failing screenshot.

## Cold-load baseline (30 December 2026)

After `npm run build`, run `node tools/assets/check-links.mjs`. The PR check
uses five fresh Chrome contexts per viewport with reduced motion and WebGL
disabled. It opens the first linked project directly, then checks keyboard focus.
On a Windows i7-12700H, median uncompressed local file sizes were 442,563 bytes
at 390 px and 592,189 bytes at 1280 px. Median times to focus were 131 ms and
135 ms. CI fails above 110% of the corresponding byte baseline. Investigate
changes before resetting it. Timings include automation overhead and are
informational. Measure deployed transfers and GPU rendering separately.

## What would earn 10/10

Every visitor can reach the right project and understand its result even if the 3D scene cannot start.

- [ ] **Core usefulness (3 points)** — Give each exhibit a concise problem, result and working destination drawn from the same configuration as the navigation. Check that changing exhibit order preserves existing deep links.
- [ ] **Reliability evidence (3 points)** — Run the built-site checks above on pull requests. Simulate a failed scene asset and loss of graphics context. Confirm navigation stays usable and a still image replaces the failed view.
- [ ] **Ease of use (2 points)** — Test keyboard order, visible focus, 200% zoom and reduced motion. Verify the fallback can be chosen without waiting for the renderer and that the configured theme matches the page.
- [ ] **Release readiness (2 points)** — Measure initial bytes and time to the first usable link over five cold loads on a named device. Set a budget from the baseline and investigate regressions above 10%. Check the deployed base path and social preview.

Reassess from 7.5/10 against the four categories above. Keep credit for existing evidence. For each completed check, record the build, environment, expected and observed result, and a link to the test or anonymised notes. Reserve full marks for demonstrated results with no unresolved critical failures in the supported workflow.

## Critical review · 30 December 2026

A persistent stills toggle (`src/pages/index.astro:72`), OG image generation (`src/pages/og.png.ts`), context-loss fallback (`src/scene/boot.ts:134`), and active `palette.ts` imports already exist; exhibit JSON files load only with the 3D scene bundle, not on initial still load.

- **ADD (`partial`):** Graduate Problem / Result / Limit / Link cards across all exhibits so they work immediately without 3D. (Archivo font for `og.png.ts` is already tracked in roadmap item 5.)
- **CUT:** Archive `draft/result-panel` once its unique commit is used.
- **Real-world run:** Measure deployed transfer size and physical GPU recovery/performance.
- **Owner decision:** How `theme.seed` / `theme.mode` should behave and where the stills toggle should sit.
