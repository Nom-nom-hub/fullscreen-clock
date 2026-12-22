# Sites deployment

- Site: Fullscreen Clock
- Site ID: `3f6c1c1e-9a2b-4f3d-8c5e-7b9a1d2e4f60`
- Production (published): <https://fullscreen-clock-uanaoy.freebuff.site>
- Preview: <https://fullscreen-clock-uanaoy-preview.freebuff.site>
- Manifest: `deploy.json` (worker `worker/index.js` serves `dist/` with SPA fallback)

Deploy: run `npm run build`, then deploy `deploy.json` to the chosen environment and publish it.
