# Excalidraw JSON reference

Cheat sheet for authoring `.excalidraw` files (Excalidraw v2 schema) by hand.
Used by the `excalidraw-diagram` skill and by tasks 3-6 of the blog-diagrams plan.

A `.excalidraw` file is a single JSON document. Drop it onto
<https://excalidraw.com> (or open with the VS Code Excalidraw extension) to
verify it renders.

---

## 1. File envelope

Top-level shape:

```json
{
  "type": "excalidraw",
  "version": 2,
  "source": "https://excalidraw.com",
  "elements": [],
  "appState": {},
  "files": {}
}
```

- `type` is always the literal string `"excalidraw"`.
- `version` is the **schema** version (currently `2`), not your file's revision.
- `source` is informational — keep the canonical URL.
- `elements` is the ordered draw list (later = on top).
- `appState` holds canvas-level settings (see section 6).
- `files` is the embedded-image registry; leave as `{}` for diagrams without
  raster images.

---

## 2. Common element fields

Every entry in `elements` shares this base shape. Below is a complete
rectangle with every field set to its project default:

```json
{
  "id": "a8Kf2pQ1vRzN7sLx",
  "type": "rectangle",
  "x": 120,
  "y": 80,
  "width": 240,
  "height": 120,
  "angle": 0,
  "strokeColor": "#1e1e1e",
  "backgroundColor": "transparent",
  "fillStyle": "hachure",
  "strokeWidth": 2,
  "strokeStyle": "solid",
  "roughness": 1,
  "opacity": 100,
  "seed": 1839204756,
  "version": 1,
  "versionNonce": 472918365,
  "isDeleted": false,
  "groupIds": [],
  "frameId": null,
  "boundElements": [],
  "updated": 1,
  "link": null,
  "locked": false
}
```

Field reference:

| Field | Type | Notes |
|---|---|---|
| `id` | string | Unique per file. 16 random alphanumeric chars is conventional. |
| `type` | string | One of `"rectangle"`, `"ellipse"`, `"diamond"`, `"line"`, `"arrow"`, `"text"`, `"freedraw"`. |
| `x`, `y` | number | Top-left in canvas units. Positive y is down. |
| `width`, `height` | number | Bounding-box size. For `line`/`arrow` it's derived from `points`. |
| `angle` | number | Rotation in radians. Default `0`. |
| `strokeColor` | hex string | Default `"#1e1e1e"`. |
| `backgroundColor` | hex string or `"transparent"` | Default `"transparent"`. |
| `fillStyle` | string | `"solid"`, `"hachure"`, `"cross-hatch"`, `"zigzag"`. Only visible when `backgroundColor != "transparent"`. |
| `strokeWidth` | 1 \| 2 \| 4 | Thin / regular / thick. |
| `strokeStyle` | string | `"solid"`, `"dashed"`, `"dotted"`. |
| `roughness` | 0 \| 1 \| 2 | `0` = clean, `1` = hand-drawn, `2` = sketchy. |
| `opacity` | 0-100 | Percent. Default `100`. |
| `seed` | int | Random int. Drives the rough.js wobble; reuse the same seed to get the same shape. |
| `version` | int | Edit count. Start at `1`. |
| `versionNonce` | int | Random int. Re-rolled by Excalidraw on each edit. |
| `isDeleted` | bool | Always `false` in saved files. |
| `groupIds` | string[] | IDs of any groups this element belongs to. `[]` if ungrouped. |
| `frameId` | string \| null | Parent frame id, or `null`. |
| `boundElements` | array | Children bound to this shape — typically `[{ "id": "<text-id>", "type": "text" }]`. |
| `updated` | int | Monotonic edit counter. `1` is fine for hand-authored files. |
| `link` | string \| null | Optional URL attached to the element. |
| `locked` | bool | `true` prevents editing. Default `false`. |

---

## 3. Element type variants

### `text`

```json
{
  "id": "tXt9bM2vQ4nWzR1c",
  "type": "text",
  "x": 140,
  "y": 110,
  "width": 200,
  "height": 60,
  "text": "Hello world",
  "fontSize": 20,
  "fontFamily": 1,
  "textAlign": "center",
  "verticalAlign": "middle",
  "containerId": null,
  "originalText": "Hello world",
  "lineHeight": 1.25
}
```

- `text` — the string content. Newlines (`\n`) supported.
- `fontSize` — `16`, `20`, `28`, or `36` are the standard sizes.
- `fontFamily` — `1` = Cascadia Code (hand-drawn), `2` = Helvetica, `3` = monospace.
- `textAlign` — `"left"` / `"center"` / `"right"`.
- `verticalAlign` — `"top"` / `"middle"` / `"bottom"`.
- `containerId` — id of the bound shape (rectangle/ellipse/diamond) or `null`
  for free-floating text.
- `originalText` — almost always identical to `text`. Excalidraw uses it to
  preserve the pre-wrapping source.
- `lineHeight` — `1.25` is the default.

Plus all the common fields from section 2.

### `arrow` and `line`

```json
{
  "id": "arR4kL8pVnQ2mTwY",
  "type": "arrow",
  "x": 360,
  "y": 140,
  "width": 160,
  "height": 0,
  "points": [[0, 0], [160, 0]],
  "lastCommittedPoint": [160, 0],
  "startBinding": { "elementId": "a8Kf2pQ1vRzN7sLx", "focus": 0, "gap": 1 },
  "endBinding":   { "elementId": "b3Hx7tWmZ9cKpRdL", "focus": 0, "gap": 1 },
  "startArrowhead": null,
  "endArrowhead": "arrow"
}
```

- `points` — array of `[x, y]` pairs **relative to the element's own
  `x`/`y`**. The first point is always `[0, 0]`. Two points = straight line;
  three or more = polyline.
- `lastCommittedPoint` — typically the last entry in `points`, or `null`.
- `startBinding` / `endBinding` — attach the endpoint to another shape:
  - `elementId` — target shape's id.
  - `focus` — `-1..1`, where on the target's edge to aim (`0` = center).
  - `gap` — pixel gap between arrowhead and target's border.
  - Use `null` for a free endpoint.
- `startArrowhead` — `null` for a plain start (default for both `line` and
  `arrow`).
- `endArrowhead` — `"arrow"` for an arrow tip; `null` for a plain line.

Plus the common fields. Note `width` and `height` are derived from `points`'
bounding box — keep them consistent.

---

## 4. Binding text to a shape

To put a centered label inside a rectangle:

1. On the **shape**, set `boundElements` to `[{ "id": "<text-id>", "type": "text" }]`.
2. On the **text**, set `containerId` to the shape's id.
3. Give the text the **same** `x`, `y`, `width`, `height` as the shape.
4. Set the text's `textAlign: "center"` and `verticalAlign: "middle"`.

Minimal example — one rectangle with one bound centered text:

```json
{
  "type": "excalidraw",
  "version": 2,
  "source": "https://excalidraw.com",
  "elements": [
    {
      "id": "rectAbc123XyZ987",
      "type": "rectangle",
      "x": 100, "y": 100, "width": 240, "height": 120,
      "angle": 0,
      "strokeColor": "#1e1e1e",
      "backgroundColor": "transparent",
      "fillStyle": "hachure",
      "strokeWidth": 2,
      "strokeStyle": "solid",
      "roughness": 1,
      "opacity": 100,
      "seed": 123456789,
      "version": 1,
      "versionNonce": 987654321,
      "isDeleted": false,
      "groupIds": [],
      "frameId": null,
      "boundElements": [{ "id": "textAbc123XyZ987", "type": "text" }],
      "updated": 1,
      "link": null,
      "locked": false
    },
    {
      "id": "textAbc123XyZ987",
      "type": "text",
      "x": 100, "y": 100, "width": 240, "height": 120,
      "angle": 0,
      "strokeColor": "#1e1e1e",
      "backgroundColor": "transparent",
      "fillStyle": "hachure",
      "strokeWidth": 2,
      "strokeStyle": "solid",
      "roughness": 1,
      "opacity": 100,
      "seed": 246813579,
      "version": 1,
      "versionNonce": 135792468,
      "isDeleted": false,
      "groupIds": [],
      "frameId": null,
      "boundElements": [],
      "updated": 1,
      "link": null,
      "locked": false,
      "text": "Hello",
      "fontSize": 20,
      "fontFamily": 1,
      "textAlign": "center",
      "verticalAlign": "middle",
      "containerId": "rectAbc123XyZ987",
      "originalText": "Hello",
      "lineHeight": 1.25
    }
  ],
  "appState": { "gridSize": 20, "viewBackgroundColor": "#ffffff" },
  "files": {}
}
```

---

## 5. Style defaults for this project

Use these across all blog diagrams for visual consistency:

| Property | Value |
|---|---|
| `strokeColor` | `"#1e1e1e"` |
| `fillStyle` | `"hachure"` (sparse hand-drawn fill) |
| `strokeWidth` | `2` |
| `roughness` | `1` (hand-drawn) |
| `fontFamily` | `1` (Cascadia Code hand-drawn) |
| `fontSize` | `20` body labels / `28` headings / `16` small annotations |

`backgroundColor` is per-element — keep `"transparent"` unless a shape
needs a fill.

---

## 6. appState block

Minimum viable `appState`:

```json
"appState": {
  "gridSize": 20,
  "viewBackgroundColor": "#ffffff"
}
```

Everything else (zoom, scroll, theme, selected elements, etc.) has sensible
defaults — Excalidraw fills them in on load.

---

## 7. Validation

JSON syntax check:

```bash
python -c "import json; json.load(open('FILE.excalidraw'))"
```

Visual check:

- Drag-drop the file onto <https://excalidraw.com>, or
- Open it via the VS Code **Excalidraw** extension
  (`pomdtr.excalidraw-editor` or the official `excalidraw.excalidraw`).

If the canvas opens empty, your `elements` array is empty or every element
is off-screen — check the `x`/`y` ranges.

---

## 8. Worked example

A complete valid `.excalidraw` file. Copy-paste as a starting point for any
diagram: one rectangle with a centered text label.

```json
{
  "type": "excalidraw",
  "version": 2,
  "source": "https://excalidraw.com",
  "elements": [
    {
      "id": "Hk7pQ2vRzN8sLxMa",
      "type": "rectangle",
      "x": 160,
      "y": 140,
      "width": 280,
      "height": 140,
      "angle": 0,
      "strokeColor": "#1e1e1e",
      "backgroundColor": "transparent",
      "fillStyle": "hachure",
      "strokeWidth": 2,
      "strokeStyle": "solid",
      "roughness": 1,
      "opacity": 100,
      "seed": 1839204756,
      "version": 1,
      "versionNonce": 472918365,
      "isDeleted": false,
      "groupIds": [],
      "frameId": null,
      "boundElements": [{ "id": "Tx4mBnQ9vWzR1cKp", "type": "text" }],
      "updated": 1,
      "link": null,
      "locked": false
    },
    {
      "id": "Tx4mBnQ9vWzR1cKp",
      "type": "text",
      "x": 160,
      "y": 140,
      "width": 280,
      "height": 140,
      "angle": 0,
      "strokeColor": "#1e1e1e",
      "backgroundColor": "transparent",
      "fillStyle": "hachure",
      "strokeWidth": 2,
      "strokeStyle": "solid",
      "roughness": 1,
      "opacity": 100,
      "seed": 2058391746,
      "version": 1,
      "versionNonce": 901827364,
      "isDeleted": false,
      "groupIds": [],
      "frameId": null,
      "boundElements": [],
      "updated": 1,
      "link": null,
      "locked": false,
      "text": "Hello, Excalidraw",
      "fontSize": 20,
      "fontFamily": 1,
      "textAlign": "center",
      "verticalAlign": "middle",
      "containerId": "Hk7pQ2vRzN8sLxMa",
      "originalText": "Hello, Excalidraw",
      "lineHeight": 1.25
    }
  ],
  "appState": {
    "gridSize": 20,
    "viewBackgroundColor": "#ffffff"
  },
  "files": {}
}
```
