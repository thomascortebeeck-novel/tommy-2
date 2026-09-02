---
name: excalidraw-diagram
description: Generate valid Excalidraw v2 JSON (.excalidraw) files from a concept brief. Use when the user asks for a diagram, flowchart, framework visual, or any conceptual sketch to embed in a blog post, slide, or doc.
---

## What this skill does

Takes a concept brief — what the diagram is about, what the nodes are, and how
they relate — and emits a valid Excalidraw v2 `.excalidraw` JSON file at the
output path the caller specifies. The file can be opened directly at
<https://excalidraw.com> (drag-drop) or via the VS Code Excalidraw extension,
and exported to SVG/PNG for embedding in blog posts, slides, or docs.

## When NOT to use this skill

- For charts driven by real data (revenue series, benchmark numbers, time
  series). Use a real charting library (Chart.js, matplotlib, Recharts).
- For screenshots, photo edits, or any raster image manipulation.
- For non-diagrammatic visuals — illustrations, icons, logos, character art.
  Use an image-generation skill instead.

## Inputs

The caller provides:

- **Concept** — one sentence describing what the diagram conveys.
- **Nodes** — labeled list of the boxes/shapes to render.
- **Relationships** — list of `source → target` pairs, with optional edge
  labels and an optional `solid` vs `dashed` distinction (e.g. "wired" vs
  "gap", "actual" vs "planned").
- **Style hints** (optional) — overrides for the project defaults. Defaults
  are roughness 1 + hand-drawn font (`fontFamily: 1`).
- **Output path** — absolute path where the `.excalidraw` file should be
  written.

## Steps

1. Read `reference.md` (in the same folder) for the v2 JSON schema, default
   field values, element-type variants (rectangle, ellipse, line, arrow,
   text), and the worked example template.
2. Sketch the layout in comments before authoring the JSON — node
   positions (x, y), sizes (width, height), and which text elements bind to
   which shapes. Excalidraw's y axis increases DOWNWARD; plan accordingly.
3. Compose the elements in this order:
   1. Shapes (rectangles, ellipses) first.
   2. Bound text labels (set `containerId` on the text element AND add the
      text element's id to `boundElements` on the shape).
   3. Connecting lines and arrows.
   4. Standalone annotations (free-floating text, captions).
4. Apply the project style defaults — see `reference.md` section 5 ("Style
   defaults") and the quick reference below.
5. Validate the JSON syntax before declaring done:
   ```bash
   python -c "import json; json.load(open('FILE.excalidraw'))"
   ```
6. Ask the caller to visually verify by opening the file at
   <https://excalidraw.com> (drag-drop the file onto the canvas) or via the
   VS Code Excalidraw extension. Diagrams that parse as valid JSON can still
   look wrong; a human eye on the canvas is the final check.

## Style defaults

Authoritative source: `reference.md` section 5. Inline quick reference:

- `strokeColor: "#1e1e1e"`
- `fillStyle: "hachure"`
- `strokeWidth: 2`
- `roughness: 1`
- `fontFamily: 1` (Excalidraw hand-drawn / Virgil)
- Font sizes: **20** body, **28** titles, **16** small annotations.

These match the visual language of the four worked examples in
`aiwebatelier-spec/blog/diagrams/` — keep new diagrams consistent unless the
caller explicitly overrides.

## Worked examples

Four reference `.excalidraw` files live under
`C:/Users/ThomasCortebeeck/aiwebatelier-spec/blog/diagrams/`. Read them
before authoring a new diagram of the same kind:

- `four-cs-toren.excalidraw` — vertical stacked rectangles for a
  hierarchical framework (4 floors + arrow + side annotations).
- `drie-ms-kader.excalidraw` — horizontal panels with bi-directional
  reinforcement arrows + title.
- `productiviteits-dip.excalidraw` — line chart with annotated
  dip-and-climb trajectory + dashed reference lines + annotated points.
- `mijn-aios-kaart.excalidraw` — hub-and-spoke map with solid vs dashed
  connection distinction ("wired" vs "gap") and cluster groupings.

## Common pitfalls

- **Y axis is inverted.** Excalidraw's y axis increases DOWNWARD. "Up on
  screen" means a SMALLER (or more negative) y value. Sketching on paper
  with the usual math convention will flip your layout.
- **One-sided text bindings.** Bound text needs BOTH halves: the text
  element must have `containerId` pointing at the shape's id, AND the
  shape must list the text element's id inside its `boundElements` array.
  Setting only one side leaves the label floating loose.
- **Single quotes in JSON.** The JSON spec only accepts double quotes.
  Single quotes around keys or strings will fail `json.load` validation
  every time. If you copy-paste from Python repr output, fix the quotes.
