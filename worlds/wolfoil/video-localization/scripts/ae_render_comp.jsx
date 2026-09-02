// ae_render_comp.jsx — render one comp from one project to a TIFF sequence.
//
// Generic replacement for the hard-coded per-pilot render scripts.  Everything
// that varies lives in a config file, so the same script serves every product
// and every language, and Friday's batch orchestrator has one thing to call.
//
// TIFF sequence rather than a single movie: two single-file AVI renders died
// mid-way, and a sequence resumes (CLAUDE.md rule 8).
//
// Config (AE_RENDER_CONFIG), one directive per line:
//   project|C:/.../CH_e_pulse_NL.aep
//   comp|EN_CH_E-PULSE MULTI E-ATF FLUID_12
//   seq|C:/.../renders/CH_NL_seq/CH_NL          -> CH_NL_[####].tif
//   proxy|BR-tire/CH_icon-ev.ai=C:/.../tire.png  (repeatable; interim assets)
//   mode|full                                    (or: verify, one frame)
//   verifyAt|12.0
//
// Proxies are applied in-session because item.replace() does not persist for
// AI-layer items, so the substitution and the render must share one session.

var SCRIPT_DIR = new File($.fileName).parent;
var CFG = new File($.getenv("AE_RENDER_CONFIG") || "");
var REPORT = new File($.getenv("AE_RENDER_REPORT") ||
                      (SCRIPT_DIR.parent.fsName + "/renders/_render_report.txt"));
var rep = [];

function done(msg) {
    rep.push(msg);
    REPORT.encoding = "UTF-8";
    REPORT.open("w"); REPORT.write(rep.join("\n")); REPORT.close();
    app.quit();
}
if (!CFG.exists) done("CONFIG MISSING: " + CFG.fsName);

CFG.open("r"); var raw = CFG.read(); CFG.close();
var lines = raw.split(/\r\n|\r|\n/);
var projPath = null, compName = null, seq = null, mode = "full", verifyAt = 12.0;
var proxies = {}, nProxy = 0;
for (var i = 0; i < lines.length; i++) {
    var s = lines[i].replace(/^\s+|\s+$/g, "");
    if (!s || s.charAt(0) === "#") continue;
    var bar = s.indexOf("|");
    if (bar < 0) continue;
    var k = s.substring(0, bar), v = s.substring(bar + 1);
    if (k === "project") projPath = v;
    else if (k === "comp") compName = v;
    else if (k === "seq") seq = v;
    else if (k === "mode") mode = v;
    else if (k === "verifyAt") verifyAt = parseFloat(v);
    else if (k === "proxy") {
        var eq = v.indexOf("=");
        if (eq > 0) { proxies[v.substring(0, eq)] = v.substring(eq + 1); nProxy++; }
    }
}
if (!projPath || !compName || !seq) done("INCOMPLETE CONFIG");

app.beginSuppressDialogs();
try {
    rep.push("project " + projPath);
    rep.push("comp    " + compName + "  mode=" + mode);
    var proj = app.open(new File(projPath));
    var comp = null;
    for (var it = 1; it <= proj.numItems; it++) {
        var c = proj.item(it);
        if (c instanceof CompItem && c.name === compName) { comp = c; break; }
    }
    if (!comp) throw new Error("comp not found: " + compName);

    // "<layer>/<file>.ai" footage is ONE LAYER of a layered Illustrator
    // file.  A flat replace() paints the whole flattened file into the
    // slot (wrong art: the FP-cog double-gear, 12 Aug round 4).  Import
    // the .ai as a COMP instead -- AE recreates one footage item per
    // layer under the same "<layer>/<file>" names -- and retarget every
    // layer that used the missing item onto its true layer item.
    var layeredCache = {};   // ai path -> true once imported

    // The aep stores each .ai layer item CROPPED to its art (FP-wires
    // 471x631), but a re-sent client file imports its layers CANVAS-sized
    // (1080x1080) -- so a swapped layer draws its art wherever the canvas
    // happens to put it and the composite falls apart (12 Aug: the COOLANT_13
    // icon rendered with a white gap and shifted wires).  The true art rect
    // inside the new canvas was measured once from AE rasters into
    // icon_art_bounds.txt; re-anchor each swapped layer to its art center
    // (fraction-preserving) and rescale by the crop/art ratio so the art
    // occupies EXACTLY the rect the designer authored.
    var artBounds = {};
    (function () {
        var bf = new File(SCRIPT_DIR.fsName + "/icon_art_bounds.txt");
        if (!bf.exists) return;
        bf.open("r"); var raw2 = bf.read(); bf.close();
        var bl = raw2.split(/\r\n|\r|\n/);
        for (var b = 0; b < bl.length; b++) {
            var s2 = bl[b].replace(/^\s+|\s+$/g, "");
            if (!s2 || s2.charAt(0) === "#") continue;
            var eq2 = s2.indexOf("=");
            if (eq2 < 1) continue;
            var parts = s2.substring(eq2 + 1).split(",");
            if (parts.length === 4)
                artBounds[s2.substring(0, eq2)] = {
                    l: parseFloat(parts[0]), t: parseFloat(parts[1]),
                    w: parseFloat(parts[2]), h: parseFloat(parts[3]) };
        }
    })();

    function layeredReplace(missingItem, aiPath) {
        if (!layeredCache[aiPath]) {
            var io = new ImportOptions(new File(aiPath));
            if (!io.canImportAs(ImportAsType.COMP)) return false;
            io.importAs = ImportAsType.COMP;
            proj.importFile(io);
            layeredCache[aiPath] = true;
        }
        var found = null;
        for (var q = 1; q <= proj.numItems; q++) {
            var cand = proj.item(q);
            if (cand instanceof FootageItem && cand !== missingItem &&
                cand.name === missingItem.name && !cand.footageMissing) {
                found = cand; break;
            }
        }
        if (!found) return false;
        var oldW = missingItem.width, oldH = missingItem.height;
        var ab = artBounds[missingItem.name];
        var needGeom = (found.width !== oldW || found.height !== oldH);
        var hits = 0, fixed = 0;
        for (var cc = 1; cc <= proj.numItems; cc++) {
            var cp = proj.item(cc);
            if (!(cp instanceof CompItem)) continue;
            for (var LL = 1; LL <= cp.numLayers; LL++) {
                try {
                    if (cp.layer(LL).source !== missingItem) continue;
                    var lyR = cp.layer(LL);
                    var a0 = null, s0 = null;
                    if (needGeom && ab && oldW > 0 && oldH > 0) {
                        try {
                            a0 = lyR.transform.anchorPoint.value;
                            s0 = lyR.transform.scale.value;
                        } catch (eT) { a0 = null; }
                    }
                    lyR.replaceSource(found, true); hits++;
                    if (a0 !== null) {
                        try {
                            var fx = a0[0] / oldW, fy = a0[1] / oldH;
                            var fW = oldW / ab.w, fH = oldH / ab.h;
                            lyR.transform.anchorPoint.setValue(
                                [ab.l + ab.w * fx, ab.t + ab.h * fy, a0.length > 2 ? a0[2] : 0]);
                            lyR.transform.scale.setValue(
                                [s0[0] * fW, s0[1] * fH, s0.length > 2 ? s0[2] : 100]);
                            fixed++;
                        } catch (eG) {
                            rep.push("  proxy GEOMWARN " + missingItem.name +
                                     " in [" + cp.name + "]#" + LL +
                                     ": keyframed transform, not re-anchored");
                        }
                    } else if (needGeom && !ab) {
                        rep.push("  proxy GEOMWARN " + missingItem.name +
                                 ": canvas " + found.width + "x" + found.height +
                                 " != placeholder " + oldW + "x" + oldH +
                                 " and no art-bounds entry -- art may sit wrong");
                    }
                } catch (eR) {}
            }
        }
        if (fixed)
            rep.push("  proxy GEOM " + missingItem.name + ": re-anchored " +
                     fixed + " layer(s) to measured art bounds");
        return hits > 0;
    }

    // Two-phase: collect FIRST, replace SECOND.  layeredReplace's importFile
    // reorders the project panel mid-loop, and an index-based scan then skips
    // every missing item whose index moved behind the cursor (12 Aug: the
    // FP-wires item was silently skipped after FP-cog's import, blocking the
    // COOLANT_13 renders).  Item REFERENCES stay valid across imports.
    var missingItems = [];
    for (var i2 = 1; i2 <= proj.numItems; i2++) {
        var fi2 = proj.item(i2);
        if (fi2 instanceof FootageItem && fi2.footageMissing) missingItems.push(fi2);
    }
    var swapped = 0, missing = missingItems.length;
    for (var m2 = 0; m2 < missingItems.length; m2++) {
        var f2 = missingItems[m2];
        if (proxies[f2.name]) {
            var tgt = proxies[f2.name];
            var layerScoped = f2.name.indexOf("/") > 0 &&
                              tgt.toLowerCase().slice(-3) === ".ai";
            try {
                if (layerScoped && layeredReplace(f2, tgt)) { swapped++; }
                else { f2.replace(new File(tgt)); swapped++;
                       if (layerScoped) rep.push("  proxy LAYERMISS (flat fallback) " + f2.name); }
            }
            catch (e1) { rep.push("  proxy FAIL " + f2.name + ": " + e1.toString()); }
        }
    }
    rep.push("  missing footage items: " + missing + ", proxied: " + swapped +
             " of " + nProxy + " configured");

    // Which missing items does THIS comp actually depend on?  A project can
    // carry hundreds of unresolved references that no rendered comp touches;
    // only the ones reachable from this comp will stop the render.
    var needed = [], seenComp = {};
    (function scan(c, depth) {
        if (depth > 12 || seenComp[c.id]) return;
        seenComp[c.id] = true;
        for (var L = 1; L <= c.numLayers; L++) {
            var ly = c.layer(L), src = null;
            try { src = ly.source; } catch (e) { continue; }
            if (!src) continue;
            if (src instanceof CompItem) scan(src, depth + 1);
            else if (src instanceof FootageItem && src.footageMissing) {
                var nm = src.name;
                for (var q = 0; q < needed.length; q++) if (needed[q] === nm) { nm = null; break; }
                if (nm) needed.push(nm);
            }
        }
    })(comp, 0);
    if (needed.length) {
        rep.push("  MISSING AND USED BY THIS COMP (" + needed.length + "):");
        for (var mi = 0; mi < Math.min(needed.length, 12); mi++)
            rep.push("    " + needed[mi]);
        // Gate (Thomas, 12 Aug): NEVER render placeholder art.  A comp that
        // still uses missing footage after the proxy pass produces frames
        // that only LOOK finished -- block instead, so the batch fails loud
        // (0 tifs) and the missing item is fixed or proxied first.
        done("BLOCKED: " + needed.length + " missing footage item(s) used " +
             "by this comp -- render refused");
    } else {
        rep.push("  no missing footage is used by this comp");
    }

    var rq = app.project.renderQueue;
    while (rq.numItems > 0) rq.item(1).remove();
    var rqi = rq.items.add(comp);
    try { rqi.applyTemplate("Best Settings"); } catch (e2) {}
    if (mode === "verify") {
        rqi.timeSpanStart = verifyAt;
        rqi.timeSpanDuration = 1.0 / comp.frameRate;
    }
    var om = rqi.outputModule(1);
    om.applyTemplate("TIFF Sequence with Alpha");
    var slash = Math.max(seq.lastIndexOf("/"), seq.lastIndexOf("\\"));
    var dir = new Folder(seq.substring(0, slash));
    if (!dir.exists) dir.create();
    om.file = new File(seq + "_[####].tif");
    rep.push("  out dir exists=" + dir.exists + "  file=" + om.file.fsName);
    function statusName(s) {
        try {
            if (s === RQItemStatus.QUEUED) return "QUEUED";
            if (s === RQItemStatus.NEEDS_OUTPUT) return "NEEDS_OUTPUT";
            if (s === RQItemStatus.UNQUEUED) return "UNQUEUED";
            if (s === RQItemStatus.RENDERING) return "RENDERING";
            if (s === RQItemStatus.WILL_CONTINUE) return "WILL_CONTINUE";
            if (s === RQItemStatus.DONE) return "DONE";
            if (s === RQItemStatus.ERR_STOPPED) return "ERR_STOPPED";
            if (s === RQItemStatus.USER_STOPPED) return "USER_STOPPED";
        } catch (e) {}
        return "?" + s;
    }
    rep.push("  status before: " + statusName(rqi.status));
    if (rqi.status === RQItemStatus.UNQUEUED) rqi.render = true;
    var t0 = new Date().getTime();
    rq.render();
    rep.push("  status after:  " + statusName(rqi.status));
    rep.push("  rendered in " + ((new Date().getTime() - t0) / 1000).toFixed(1) + "s");
} catch (e) {
    rep.push("ERROR: " + e.toString() + (e.line ? " @line " + e.line : ""));
}
app.endSuppressDialogs(false);
done("OK");
