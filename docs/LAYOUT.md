# Responsive layout

One design looks right on any screen shape. You do not need separate copies.

## Aspect classes

Fullscreen Clock groups screens into three classes by width ÷ height:

| Class | Shape | Examples |
| --- | --- | --- |
| **Wide** | 16:9 and wider | 1920×1080, 2560×1080, 3840×2160 |
| **Square-ish** | Between 16:9 and 3:4 | 1680×1050, 1440×1080, 1280×1024 |
| **Portrait** | 3:4 and taller | 1080×1920, 1024×1366 |

The design keeps its original canvas and element positions. Each element can also carry one layout rule for each class.

## What a rule can do

In **Studio → Layout → Responsive layout**, select an element and choose the shape tab: **Wide**, **Square-ish** or **Portrait**. The controls are:

- **Pin** to left, center or right, and to top, middle or bottom. The 3×3 grid covers edges, corners and center.
- **Scale with** the shortest side, width or height. A rule can also carry a scale multiplier.
- **Size limits**: minimum and maximum width and height.
- **Hide on** the chosen shape.
- **Keep inside safe area**, when an element is pinned to an edge or corner.

The shape bar at the top of the canvas previews the selected shape. Only the **Wide** preview lets you drag and resize the base design. Use **Use automatic fallback** to remove a class rule and return to scaling.

Rules show in the inspector only when they matter. Each shape tab has a small dot when the element has a rule for that shape.

## Fallback when a shape has no rule

If an element has no rule for the current shape class, the resolver scales the whole design down or up uniformly and centers it. It never stretches the design. This keeps older designs and marketplace items without rules safe.

## Safe area

Each class has a safe-area inset as a fraction of the screen width and height:

| Class | Side inset | Top/bottom inset |
| --- | --- | --- |
| Wide | 4% | 5% |
| Square-ish | 5% | 5% |
| Portrait | 5.5% | 4.5% |

Safe areas are on by default. The guide shows in Studio while editing only. It never shows in Clock Mode or the screensaver. Edit the insets in **Design → Safe area**; each shape class stores its own value.

Pinned elements stay inside the safe rectangle unless you turn **Keep inside safe area** off. An element larger than the safe rectangle is centered inside it.

## Layout units

The resolver normalizes any viewport to about 1080 pixels on its short side, keeping the real aspect ratio. A 4K screen and a 1080p screen with the same shape get the same layout geometry. Text, padding, borders, shadows, glow and pixel-based element settings scale with the element.

## Built-in presets and marketplace designs

All 12 built-in presets ship with real rules for Wide, Square-ish and Portrait. They keep the 1920×1080 composition on 16:9 screens and pin, scale or hide elements on other shapes. For example, Minimal enlarges its clock on portrait, Futuristic hides its side rings on portrait, and Luxury stretches its bottom rule on ultrawide.

Marketplace design packages may include layout rules (schema version 2) or omit them (version 1 or 2). Designs without rules use the fallback scaling described above.

## Schema, migration and bad data

- The design schema is now version **2**. The portable export envelope uses `schemaVersion: 2`.
- Version 1 designs migrate to version 2 when loaded. Element positions, sizes, styles, variants, timeline and assets stay unchanged. No rules are invented for old designs.
- Version 1 and 2 files both import and export. Layout rules and safe areas survive a round trip.
- Unknown classes and bad or inverted rule values are dropped or fixed. A class with no valid rule falls back to uniform scaling. A broken rule never crashes the app.
- Future schema versions are rejected cleanly by the importer.
