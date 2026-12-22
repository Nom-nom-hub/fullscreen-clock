# Decentralized Marketplace

Fullscreen Clock has a marketplace that lives in plain files on GitHub. There is no central server or database. The official repository contains the default catalog, and any third party can publish a compatible repository and add it to the app.

## Flow

| Step | Where it happens | What happens |
| --- | --- | --- |
| 1. Official catalog | `marketplace/catalog.json` in `Nom-nom-hub/fullscreen-clock` | The default source of the app. |
| 2. Submission | `marketplace/submissions/designs/<id>.json`, `marketplace/submissions/plugins/<id>.json` | A developer opens a pull request that adds one package file. |
| 3. Validation | `.github/workflows/marketplace.yml` -> `marketplace/scripts/validate.mjs` | GitHub Actions checks changed submissions on every pull request and fails on any rule violation. |
| 4. Publication | `marketplace/scripts/build-catalog.mjs` on merge to `main` | The workflow rebuilds `catalog.json` and commits it when it changed. The item is in the public catalog. |
| 5. Download and cache | App: Settings / Marketplace page -> `syncMarketplace()` | The app fetches `catalog.json` from every configured source (12 s timeout) and stores the last good catalog per source in the saved app state (SQLite on Windows, local storage in the browser). When the network is down, the cached catalog is used. |
| 6. Local install | App: `installMarketplaceItem()` | The package JSON is downloaded from the item `path` (resolved against the catalog URL), validated again in the app, and added to local designs / components / shaders. Uninstall removes exactly what the item added. |
| 7. Third-party catalogs | App: Marketplace -> Sources | A user adds any HTTPS `catalog.json` URL (for example a raw GitHub URL of a fork or another repository). Items from that source show next to the official items. |

## Repository layout

```
marketplace/
  catalog.json                  generated catalog (official source)
  submissions/
    designs/<id>.json           design packages
    plugins/<id>.json           plugin packages (shaders, components, designs)
  scripts/
    lib.mjs                     shared validation rules
    validate.mjs                CLI validator (pull requests and local use)
    build-catalog.mjs           catalog generator
    selftest.mjs                validator self-test (runs in CI)
  templates/
    design-submission.json      starter package
    plugin-submission.json      starter package
```

A third-party repository needs only a `catalog.json` and the files its `path` fields point to. Copying the `marketplace/` folder gives a working setup with validation and automatic catalog builds.

## Catalog schema

```json
{
  "schemaVersion": 1,
  "name": "Fullscreen Clock Official Marketplace",
  "description": "...",
  "generatedAt": "2026-12-22T17:15:45.434Z",
  "items": [
    {
      "id": "aurora-grid",
      "kind": "design",
      "name": "Aurora Grid",
      "version": "1.0.0",
      "author": "Fullscreen Clock Team",
      "description": "...",
      "tags": ["ambient", "digital", "shader"],
      "license": "MIT",
      "path": "submissions/designs/aurora-grid.json",
      "updatedAt": "2026-12-22T17:30:00.000Z"
    }
  ]
}
```

- `kind` is `design` or `plugin`.
- `path` is relative to the URL of `catalog.json`. The app resolves it with `new URL(path, catalogUrl)`.
- Item ids must be unique within a catalog. The app also combines the source id and the item id, so two sources may use the same item id without a clash.

## Package schemas

### Design package

```json
{
  "kind": "design",
  "id": "aurora-grid",
  "name": "Aurora Grid",
  "version": "1.0.0",
  "author": "Fullscreen Clock Team",
  "description": "Airy digital clock over a slow aurora shader field.",
  "license": "MIT",
  "tags": ["ambient"],
  "updatedAt": "2026-12-22T17:30:00.000Z",
  "design": { "...Fullscreen Clock design object (version 1, origin imported)..." }
}
```

`design.id` must equal the package `id`. Designs may use every creative feature: SVG elements, ambient widgets, audio visualizers, components, timeline animation, variants and shader backgrounds.

### Plugin package

```json
{
  "kind": "plugin",
  "id": "neon-shaders",
  "name": "Neon Shaders",
  "version": "1.0.0",
  "author": "Fullscreen Clock Team",
  "description": "Two animated WebGL background shaders.",
  "license": "MIT",
  "tags": ["shader"],
  "updatedAt": "2026-12-22T17:30:00.000Z",
  "shaders": [{ "id": "neon-grid", "name": "Neon Grid", "glsl": "void main() { ... }" }],
  "components": [{ "id": "cmp-header-lockup", "name": "Header Lockup", "width": 520, "height": 110, "elements": [] }],
  "designs": []
}
```

At least one of `shaders`, `components` or `designs` must be present. On install, a plugin adds:

- its shaders to the background shader list (usable with background type `shader`, preset `custom` and `pluginShaderId`),
- its components to the reusable component list (usable with the `component` element type),
- its designs to the Library as imported designs.

## Validation rules (GitHub Actions and local script)

`marketplace/scripts/lib.mjs` is the single source of truth. The same file runs in CI and in the self-test.

- File: valid JSON, at most 400 KB, name equals `<id>.json`, placed under `submissions/designs/` (design) or `submissions/plugins/` (plugin). `id` matches `^[a-z0-9][a-z0-9-]{2,47}$`.
- Metadata: `name` 1..60, `author` 1..60, `description` 1..300, `license` 1..40, `version` semver `x.y.z`, up to 8 short tags, optional ISO `updatedAt`.
- No code: the raw text and the decoded fields must not contain `<script`, `</script`, `javascript:`, `vbscript:`, `data:text/html` or inline event handlers (`onerror=`, `onload=`, `onclick=`, and similar).
- Designs: version 1, canvas 320..7680 x 240..4320, 1..120 elements, every element validated (type from the 22 known types, position, size, style, config, animation). Up to 12 variants. SVG elements need `<svg>` markup. Image/video backgrounds must use safe URLs. Custom GLSL in shader backgrounds follows the shader rules.
- Plugins: up to 8 designs, 8 shaders and 8 components. Shader ids match `^[a-z0-9][a-z0-9-]{1,40}$`, component ids match `^cmp-[a-z0-9][a-z0-9-]{1,40}$`.
- Shaders: 20..6000 characters, define `void main()` and write `gl_FragColor`, no `#`, no `for`, `while`, `sampler`, `texture`, `texture2D`, `discard`, `uniform`, `varying`, `attribute` or `precision`. This guarantees bounded GPU work: the app supplies the uniform header.
- Global uniqueness: package ids, inner design ids, shader ids and component ids are unique across the whole marketplace.
- Anti-bloat names: package, design, shader and component display names must be unique across the marketplace, compared after dropping case and punctuation. A design name must not reuse a built-in preset name (Minimal, Midnight, Studio, Luxury, Retro, Terminal, Futuristic, Analog Classic, Flip Studio, Ambient, OLED, Minimalist White).

Run locally:

```bash
node marketplace/scripts/validate.mjs --all
node marketplace/scripts/selftest.mjs
node marketplace/scripts/build-catalog.mjs
```

The **Marketplace** workflow (`.github/workflows/marketplace.yml`) runs on every pull request that touches `marketplace/**` (validating changed submission files), and on pushes to `main` that touch submissions, scripts or templates (validating everything, running the self-test, then rebuilding `catalog.json` and committing it when it changed).

## Safety in the app

- Catalog responses are parsed and checked (`parseCatalog`): `schemaVersion` 1, item fields with safe ids, `kind` in `design`/`plugin`, `path` must be a relative path without `..` or a scheme. Non-HTTPS third-party sources are rejected (local development URLs on `localhost` are allowed).
- Packages are parsed with `parsePackage`. Designs go through the normal `validateDesign` pipeline (origin forced to `imported`). SVG markup is sanitised. Custom shaders go through the same GLSL checks and the WebGL renderer falls back to a CSS gradient when a shader does not compile.
- Install never runs code from a package. Shaders and data are the only executable-adjacent pieces, and both are constrained (GLSL without loops or preprocessor lines, SVG without scripts or handlers).
- Installed plugins are recorded in local state with the ids they added. Uninstalling removes those designs, components and shaders.

## Limits

- Catalog fetch timeout is 12 seconds per source.
- Network access is required for sync and install; the cached catalog keeps the store browsable offline and installed items keep working offline.
- In the Windows desktop app the webview CSP must allow the catalog hosts. From version 1.3.1 `connect-src` allows `https://raw.githubusercontent.com`, `https://api.github.com` and any `https:` host so third-party catalogs work. Earlier 1.3.0 builds allowed only the weather API, so sync failed there. See `docs/WINDOWS.md`, section "Network access and CSP".
- Installing a newer version of the same item replaces the previous installation record for that catalog item when it is installed again (uninstall first to remove old files).
