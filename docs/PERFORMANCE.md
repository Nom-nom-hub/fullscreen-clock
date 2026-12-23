# Performance measurements

Date: 2026-12-23. No new features and no look changes.

## How the numbers were taken

- Build: production `dist/` from `npm run build`, served by `vite preview --host 0.0.0.0 --port 3000 --strictPort`.
- Browser: Chromium driven by Playwright through the preview URL, viewport 1440 × 900, active page.
- Seeds: `localStorage` key `fsc.state.v1` filled before navigation. Saved designs are clones of a 6-element design with unique names (`Perf Design #001` and so on), so duplicate cleanup does not merge them. The 12 built-in designs stay, giving 12 / 62 / 212 cards for 0 / 50 / 200 saved designs.
- Heavy design for Design Studio: one saved design with 160 cloned elements.
- Marketplace: catalog and package are the repository files `marketplace/catalog.json` and `marketplace/submissions/designs/aurora-grid.json`, served by Playwright request routing for the timing runs, so network time is excluded. The click pass used the live catalog and package from the official source.
- Runs: 5 fresh navigations per scenario. Tables show the median and the 5 runs. Times come from `performance.now()` inside the page.
- Definitions:
  - Library first paint: navigation start to the first `requestAnimationFrame` after `.page .design-grid` exists.
  - Design Studio open: capture click on “Edit in Studio” to the next `requestAnimationFrame` after `.studio .canvas-frame` exists.
  - Library ↔ Marketplace switch: capture click on the sidebar button to the next `requestAnimationFrame` after `.mkt-tabs` or `.page .design-grid` exists. Run with 200 saved designs.
  - Marketplace install: capture click on “Install Aurora Grid” to the next `requestAnimationFrame` after the “Uninstall Aurora Grid” button exists.

These are short runs on a shared cloud VM, so there is noise. The run lists are included.

## Baseline (before any change)

| Scenario | Median | Runs (ms) |
| --- | ---: | --- |
| Library first paint, 0 saved | 532.7 ms | 449.5, 532.7, 867.1, 892.6, 428.8 |
| Library first paint, 50 saved | 813.0 ms | 813.0, 826.5, 851.6, 626.1, 636.2 |
| Library first paint, 200 saved | 1075.6 ms | 1032.1, 1142.9, 1078.8, 1020.7, 1075.6 |
| Design Studio open, 160 elements | 48.5 ms | 77.0, 46.1, 75.6, 48.5, 44.2 |
| Library → Marketplace, 200 saved | 121.1 ms | 91.3, 121.1, 130.0, 140.1, 114.0 |
| Marketplace → Library, 200 saved | 492.3 ms | 547.2, 435.6, 492.3, 518.5, 436.2 |
| Install Aurora Grid | 255.6 ms | 159.3, 290.1, 223.1, 255.6, 272.7 |

## Fix 1: lazy-load secondary screens, defer font and video startup

Changes: `React.lazy` + `Suspense` for non-Library screens; `registerStoredFonts()` and `hydrateVideoAssets()` moved into `idleAfterPaint`. Main bundle dropped from about 650 kB to 486 kB at this point.

| Scenario | Before | After Fix 1 | Runs after Fix 1 (ms) |
| --- | ---: | ---: | --- |
| Library first paint, 0 saved | 532.7 ms | 757.0 ms | 523.6, 757.0, 956.3, 688.5, 1366.1 |
| Library first paint, 50 saved | 813.0 ms | 740.9 ms | 740.9, 728.8, 776.4, 848.2, 710.2 |
| Library first paint, 200 saved | 1075.6 ms | 1094.9 ms | 1175.2, 1094.9, 1137.9, 895.3, 1069.1 |

Result: this did not prove a Library win by itself; the runs are noisy and 0/200 were not better. It is kept only together with Fix 2 and with Design Studio eager (see the regression note below).

## Fix 2: lazy card previews, memoized previews, deferred filtering, smaller stores

Changes:

- Library cards mount their preview only when near the viewport (`IntersectionObserver`) and unmount it away from the viewport; `PreviewStage` is memoized. This also removes off-screen preview work when returning from Marketplace.
- Library search uses `useDeferredValue(query)` so typing does not rebuild the grid at keyboard speed.
- `MarketplacePreview` is memoized, so installed state changes do not re-render all catalog previews.
- `Library.tsx` split into `Library.tsx`, `DesignCard.tsx`, `LibraryDialogs.tsx`, `libraryView.ts` (1047 → 664 lines).
- `appStore.ts` split into `appStore.ts`, `stateHydration.ts`, `marketplaceHelpers.ts`, `componentHelpers.ts` (1380 → 986 lines).
- Design Studio stays eager. Lazy-loading Design Studio made Studio open 227.3 ms (runs 294.8, 227.3, 238.5, 179.7, 223.3) against 48.5 ms baseline, so that import was reverted. Main bundle is 580.7 kB, up from the Fix 1 intermediate 486 kB and down from about 650 kB baseline.

Final results after Fix 2:

| Scenario | Before | After | Runs after (ms) |
| --- | ---: | ---: | --- |
| Library first paint, 0 saved | 532.7 ms | 397.4 ms | 990.8, 467.5, 348.0, 397.4, 352.3 |
| Library first paint, 50 saved | 813.0 ms | 367.0 ms | 359.5, 359.5, 367.0, 416.6, 394.1 |
| Library first paint, 200 saved | 1075.6 ms | 616.8 ms | 531.1, 1054.0, 1840.6, 616.8, 535.3 |
| Design Studio open, 160 elements | 48.5 ms | 51.4 ms | 53.2, 45.5, 51.4, 45.3, 51.9 |
| Library → Marketplace, 200 saved | 121.1 ms | 120.6 ms | 232.5, 120.6, 102.5, 143.9, 107.7 |
| Marketplace → Library, 200 saved | 492.3 ms | 119.3 ms | 114.9, 119.3, 97.3, 133.5, 142.8 |
| Install Aurora Grid | 255.6 ms | 221.8 ms | 264.7, 245.4, 221.8, 188.6, 220.8 |

Install was 260.4 ms before the `MarketplacePreview` memo and 221.8 ms after. Library 0 and 200 still show large run-to-run spread; medians and typical runs are lower, not every single run.

## What is still slow

- First ever open of Marketplace loads its lazy chunk: 232.5 ms in run 1, then about 100–144 ms with the chunk cached.
- Install Aurora Grid is still about 220 ms: package download, validation, deduplication and state write.
- Library with 200 saved designs still takes about 530–620 ms typical (616.8 ms median, one 1840.6 ms outlier): 212 cards, their DOM, and the visible previews remain the cost.
- Design Studio on a 160-element design is about 51 ms, essentially unchanged.

## Round 2: virtual Library grid and idle Marketplace warm-up

No new features and no look changes. Same browser, viewport, seeding and in-page timing as above, except where noted.

### Fix 3: virtual Library grid

Changes:

- `VirtualDesignGrid` renders only the rows in view plus 2 buffer rows. At 1440 × 900 with 200 saved designs (211 cards, 3 columns in the expanded-sidebar layout) the top of the page mounts 12 cards instead of 211; while scrolling, the grid mounts about 17 cards. The spacer keeps the full scroll height, so the last row is reachable.
- Rows keep the existing card DOM, selection, drag handlers and action buttons. Row-boundary Tab and Shift+Tab move to the next/previous card and focus it after its row mounts. The focused row stays mounted during a scroll, so focus is not lost.
- Pure layout math lives in `src/library/virtualGrid.ts`.

| Scenario | Before (fresh pre-virtual run) | After | Runs after (ms) |
| --- | ---: | ---: | --- |
| Library first paint, 200 saved | 804.9 ms | 501.7 ms | 634.8, 465.8, 501.7, 1206.8, 483.4 |
| Cards mounted at top with 200 saved | 212 | 12 | 12, 12, 12, 12, 12 |

The previous round measured 616.8 ms for the same first paint (runs 531.1, 1054.0, 1840.6, 616.8, 535.3). Runs are noisy; typical runs after the virtual grid are about 466–635 ms, and one run hit 1206.8 ms.

### Fix 4: idle Marketplace chunk and preview warm-up

Changes:

- `idleWhenFree` (`src/services/idle.ts`) waits for `requestIdleCallback` with enough free time, visible page and no data-saver. It tries again later instead of forcing work through a busy main thread.
- After the Library is ready, `App.tsx` imports the Marketplace chunk and calls `warmMarketplacePreviews()` (`src/marketplace/warm.ts`). That asks `requestPreview` for the first 8 official design cards. Existing cache entries are reused; nothing clears the preview cache.

First Marketplace open (fresh navigation, wait for Library paint, 3 seconds of idle, then click Marketplace; first run and median):

| Scenario | Before (fresh pre-warm run) | After | Runs after (ms) |
| --- | ---: | ---: | --- |
| First Marketplace open after Library | 219.9 ms median, first run 616.6 ms | 127.7 ms median, first run 127.7 ms | 127.7, 128.7, 142.8, 109.9, 121.4 |

In the previous round the first open loaded the chunk while the user waited: 232.5 ms first run, 120.6 ms median with the chunk cached. In all 5 warm-up runs, the Marketplace chunk and 8 preview packages were already requested before the click.

### Guards added

- `tests/perf.test.ts`: fails if the Library maps every card directly instead of using `VirtualDesignGrid`, and checks the virtual window keeps the rendered set small and the last row reachable for 211 cards.
- `tests/marketplace.test.ts`: fails if repeated preview requests during scrolling refetch or replace the cached entry, and if Library scroll, virtual grid, warm-up or App code calls `clearPreviews`.

## Verification

- `npx tsc --noEmit`: pass.
- `npx vitest run`: 47 files, 475 tests pass (471 before this round; 4 new guards).
- `npm run build`: pass.
- Marketplace validator and self-test: pass.
- Host-name scan: clean.
- Browser pass at 1440 × 900 on the production build with 200 saved designs: top of Library mounted 12 cards; wheel scroll to bottom (last card `Perf Design #199` visible, 17 cards mounted); selection survived scrolling; opened the last design in Design Studio and came back; installed the Neon Shaders plugin in Marketplace (toast, Uninstall button) with the 200 designs still intact. Also checked Tab and Shift+Tab across the virtual row boundary, and drag of a card into a new collection. Installing a design package at 200 saved designs is still refused by the 200 custom-design limit.
- Source-guard tests that read `Library.tsx` and `appStore.ts` now read the new split files too; the same assertions and the same 471 tests remain.

No release was made for this round.
