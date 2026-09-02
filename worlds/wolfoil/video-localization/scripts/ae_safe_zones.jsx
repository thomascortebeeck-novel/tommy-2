// Safe-area map: what actually blocks a text layer from widening (R-V2-6).
//
// Thomas, 17 Aug: text may widen "until the black side" of the frame and must
// never overlap animated icons.  Guessing those boundaries from pixels is how
// this programme got burned before; the AEP knows them as LAYER GEOMETRY, so
// they are read from there.
//
// For every ROOT comp of every configured project this walks the non-text
// layers and records each one's bounds at several sample times spanning its
// own in/out (animated layers sweep; the union over samples is what must not
// be touched).  Python decides which of these are BLOCKERS for which text
// layer -- this script only reports geometry, it decides nothing.
//
// Layers skipped: text (they are the things being fitted), layers that never
// show (enabled=false, zero opacity at every sample), and full-frame layers
// (backgrounds/footage covering >=96% of the comp area -- everything sits on
// top of those by design, so they can never be a widen limit).
//
// Config: AE_INVENTORY_CONFIG (slug|aep per line), same file the inventory
// walker reads.  Output: inventory/_safe_zones_<slug>.json
//   {comp, width, height, layers: [{name, index, kind, samples: [
//       {t, x, y, w, h, opacity}...]}]}
//
// Run: AfterFX.exe -m -noui -r scripts/ae_safe_zones.jsx

var SCRIPT_DIR = new File($.fileName).parent;
var BASE = SCRIPT_DIR.parent;
var CONFIG = new File($.getenv("AE_INVENTORY_CONFIG") ||
                      (SCRIPT_DIR.fsName + "/ae_inventory_config.txt"));
var SAMPLES = 7;            // per layer, spread over its own in..out

function jstr(s) {
    s = String(s === null || s === undefined ? "" : s);
    return '"' + s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')
                  .replace(/\r/g, "\\r").replace(/\n/g, "\\n") + '"';
}

function layerKind(ly) {
    if (ly instanceof ShapeLayer) return "shape";
    if (ly instanceof TextLayer) return "text";
    if (ly.nullLayer) return "null";
    if (ly.source && ly.source instanceof CompItem) return "precomp";
    if (ly.source && ly.source.mainSource &&
        ly.source.mainSource instanceof SolidSource) return "solid";
    return "footage";
}

function boundsAt(ly, comp, t) {
    // sourceRect in layer space -> comp space through the layer transform.
    var r;
    try { r = ly.sourceRectAtTime(t, false); } catch (e) { return null; }
    if (!r || !(r.width > 0) || !(r.height > 0)) return null;
    var corners = [[r.left, r.top], [r.left + r.width, r.top],
                   [r.left, r.top + r.height],
                   [r.left + r.width, r.top + r.height]];
    var minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
    for (var i = 0; i < corners.length; i++) {
        var p;
        try {
            p = ly.sourcePointToComp([corners[i][0], corners[i][1]]);
        } catch (e2) { return null; }
        if (p[0] < minX) minX = p[0];
        if (p[0] > maxX) maxX = p[0];
        if (p[1] < minY) minY = p[1];
        if (p[1] > maxY) maxY = p[1];
    }
    return {x: minX, y: minY, w: maxX - minX, h: maxY - minY};
}

function walkComp(comp, out) {
    var rows = [];
    for (var i = 1; i <= comp.numLayers; i++) {
        var ly = comp.layer(i);
        var kind = layerKind(ly);
        // TEXT layers are kept in the dump: the classifier needs their
        // comp-space bounds to know what sits to their right, and the
        // inventory only carries layer-space rects.
        if (kind === "null") continue;
        if (!ly.enabled) continue;
        var t0 = Math.max(0, ly.inPoint), t1 = Math.min(comp.duration, ly.outPoint);
        if (!(t1 > t0)) continue;
        var samples = [], anyVisible = false, fullFrame = true;
        for (var s = 0; s < SAMPLES; s++) {
            var t = t0 + (t1 - t0) * (SAMPLES === 1 ? 0 : s / (SAMPLES - 1));
            // clamp a hair inside the span so out-point sampling stays valid
            t = Math.min(Math.max(t, t0 + 0.001), t1 - 0.001);
            var op = 100;
            try { op = ly.property("Opacity").valueAtTime(t, false); } catch (eO) {}
            var b = boundsAt(ly, comp, t);
            if (b === null) continue;
            if (op > 1) anyVisible = true;
            // Text is never "full frame" for filtering purposes; the 96%
            // rule exists to drop backgrounds, not the layers being fitted.
            if (kind === "text" ||
                b.w < comp.width * 0.96 || b.h < comp.height * 0.96)
                fullFrame = false;
            samples.push("{\"t\":" + t.toFixed(2) +
                         ",\"x\":" + b.x.toFixed(1) + ",\"y\":" + b.y.toFixed(1) +
                         ",\"w\":" + b.w.toFixed(1) + ",\"h\":" + b.h.toFixed(1) +
                         ",\"opacity\":" + op.toFixed(0) + "}");
        }
        if (!samples.length || !anyVisible || fullFrame) continue;
        rows.push("{\"name\":" + jstr(ly.name) + ",\"index\":" + i +
                  ",\"kind\":" + jstr(kind) +
                  ",\"samples\":[" + samples.join(",") + "]}");
    }
    out.push("{\"comp\":" + jstr(comp.name) +
             ",\"width\":" + comp.width + ",\"height\":" + comp.height +
             ",\"layers\":[" + rows.join(",") + "]}");
}

(function () {
    app.beginSuppressDialogs();
    if (!CONFIG.exists) { app.endSuppressDialogs(false); return; }
    CONFIG.open("r");
    var lines = [];
    while (!CONFIG.eof) lines.push(CONFIG.readln());
    CONFIG.close();
    for (var n = 0; n < lines.length; n++) {
        var ln = lines[n].replace(/^\s+|\s+$/g, "");
        if (!ln || ln.charAt(0) === "#") continue;
        var bar = ln.indexOf("|");
        if (bar < 0) continue;
        var slug = ln.substring(0, bar);
        var path = ln.substring(bar + 1);
        var f = new File(path);
        if (!f.exists) continue;
        app.open(f);
        var out = [];
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            // Root comps only: the EN_ display comps are what gets rendered,
            // and their precomp content arrives through the precomp layer's
            // own bounds.
            if (it instanceof CompItem && it.name.indexOf("EN_") === 0)
                walkComp(it, out);
        }
        var of = new File(BASE.fsName + "/inventory/_safe_zones_" + slug + ".json");
        of.encoding = "UTF-8";
        of.open("w");
        of.write("[" + out.join(",\n") + "]");
        of.close();
        app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES);
    }
    app.endSuppressDialogs(false);
})();
