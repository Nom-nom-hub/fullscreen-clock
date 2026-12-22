# Fullscreen Clock Marketplace

This folder is the official marketplace repository for Fullscreen Clock. It is a plain folder of JSON files on GitHub, so anyone can submit, review and fork it.

## How it works

1. `marketplace/submissions/designs/<id>.json` and `marketplace/submissions/plugins/<id>.json` hold the packages.
2. `marketplace/catalog.json` is generated from the submissions by `marketplace/scripts/build-catalog.mjs`.
3. Pull requests that touch this folder run the **Marketplace** GitHub Actions workflow. It validates every changed submission with `marketplace/scripts/validate.mjs`.
4. When a pull request is merged to `main`, the workflow rebuilds `catalog.json` and commits it. The new item is now in the public catalog.
5. The Fullscreen Clock app downloads `catalog.json`, caches it on the device, and installs packages into local storage.

## Submit a design or plugin

1. Copy the matching template:
   - `templates/design-submission.json` -> `submissions/designs/<id>.json`
   - `templates/plugin-submission.json` -> `submissions/plugins/<id>.json`
2. Set a unique `id` (lowercase letters, digits and dashes, 3 to 48 characters). The file name must be `<id>.json`.
3. Export your design from Fullscreen Clock Studio (`Export`), and put the design object in the `design` field (for a design package) or in the `designs` array (for a plugin package).
4. Open a pull request. The validation job tells you about every problem in the **Checks** tab.

You can run the same checks locally with Node.js 20 or newer:

```bash
node marketplace/scripts/validate.mjs marketplace/submissions/designs/my-design.json
node marketplace/scripts/validate.mjs --all
node marketplace/scripts/build-catalog.mjs
node marketplace/scripts/selftest.mjs
```

## Rules

- Ids are unique across the whole marketplace: package ids, plugin design ids, shader ids and component ids.
- Display names are unique across the whole marketplace (case and punctuation are ignored), and a design may not reuse the name of a built-in preset. No entries that duplicate an existing capability.
- A package file is at most 400 KB. A design has 1 to 120 elements. A plugin has at most 8 designs, 8 shaders and 8 components.
- Only data is accepted. Packages must not contain scripts, inline event handlers, `javascript:` links or `data:text/html` links. SVG markup is sanitised by the app again on import.
- Custom shaders are WebGL1 fragment shader bodies with `void main()` that write `gl_FragColor`. They must not use preprocessor lines, loops (`for`, `while`), texture sampling, `uniform`, `varying` or `attribute`. The app adds its own header with `u_resolution`, `u_time`, `u_intensity`, `u_c1`, `u_c2` and `u_c3`.
- Image and video backgrounds must use an `https://` URL, `asset://...`, or a safe `data:image/...;base64` / `data:video/...;base64` URL.

## Publish your own marketplace repository

You do not need this repository to publish designs and plugins:

1. Create any public repository (or static HTTPS host) with the same layout: a `catalog.json` plus the item JSON files it points to. The `marketplace/` folder here is a complete example you can copy, including the scripts and the GitHub Actions workflow.
2. Edit `catalog.json` yourself, or copy `scripts/build-catalog.mjs` and run it on each change.
3. In Fullscreen Clock, open **Marketplace -> Sources** and add the HTTPS URL of your `catalog.json` (a raw GitHub URL works). For example: `https://raw.githubusercontent.com/<owner>/<repo>/main/marketplace/catalog.json`.
4. Your catalog appears in the store next to the official one. Each item is marked with its source.

Third-party catalogs follow the same schema, so the app applies the same validation and safety checks when it installs an item from any source.

See [docs/MARKETPLACE.md](../docs/MARKETPLACE.md) for the schema and architecture.
