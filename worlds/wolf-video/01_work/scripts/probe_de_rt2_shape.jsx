// probe_de_rt2_shape.jsx - Reco Tool_2 at the frame where the VIN label is
// actually on screen (f180, not the f608 the comment carries), plus the vector
// contents of the cyan pills so we know whether the width is a static Size or a
// keyframed one. CLAUDE.md flags the keyframed pill as the known-hard case, so
// find out before promising the fix.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var out = REPO + "/01_work/probe_de_rt2_shape_out.txt";
    var res = [];
    function log(s) { res.push(s); }
    var P = "DE_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_";
    function canon(s) {
        var o = "", p = String(s || "").replace(/\x03/g, "\r").split("\r");
        for (var i = 0; i < p.length; i++) o += (i ? " / " : "") + p[i].replace(/^\s+|\s+$/g, "");
        return o;
    }
    function findComp(n) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === n) return it;
        }
        return null;
    }
    function R(ly, comp, t) {
        try {
            comp.time = t;
            var rr = ly.sourceRectAtTime(t, false);
            var p1 = ly.sourcePointToComp([rr.left, rr.top]);
            var p2 = ly.sourcePointToComp([rr.left + rr.width, rr.top + rr.height]);
            return { l: Math.min(p1[0], p2[0]), r: Math.max(p1[0], p2[0]),
                     t: Math.min(p1[1], p2[1]), b: Math.max(p1[1], p2[1]),
                     cx: (p1[0] + p2[0]) / 2, cy: (p1[1] + p2[1]) / 2 };
        } catch (e) { return null; }
    }
    // walk a shape layer's vector tree and report every Size / Position leaf
    function walkVec(grp, pad, depth) {
        if (depth > 6) return;
        for (var i = 1; i <= grp.numProperties; i++) {
            var p = grp.property(i);
            var nm = p.name, mn = p.matchName;
            if (p.propertyType === PropertyType.PROPERTY) {
                if (/Size|Position|Scale/i.test(nm) || /Rect-0002|Rect-0003|Ellipse-0003/.test(mn)) {
                    var v = "";
                    try {
                        var val = p.value;
                        v = (val instanceof Array) ? ("[" + val[0].toFixed(1) + "," + val[1].toFixed(1) + "]")
                                                   : String(val);
                    } catch (e) { v = "?"; }
                    log(pad + "  * " + nm + " (" + mn + ") = " + v + " keys=" + p.numKeys);
                }
            } else if (p.numProperties) {
                log(pad + "  [" + nm + "] " + mn);
                walkVec(p, pad + "  ", depth + 1);
            }
        }
    }
    try {
        var want = "DE_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) {
            try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC) {}
            app.open(new File(REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/" + want));
        }
        log("project=" + decodeURI(app.project.file.name));

        var comp = findComp(P + "Reco Tool_2");
        var FRAMES = [150, 180, 210];
        for (var f = 0; f < FRAMES.length; f++) {
            var t = FRAMES[f] / comp.frameRate;
            comp.time = t;
            log("\n########## Reco Tool_2 @f" + FRAMES[f] + " ##########");
            for (var k = 1; k <= comp.numLayers; k++) {
                var ly = comp.layer(k);
                var r = R(ly, comp, t);
                if (!r) continue;
                // only what is plausibly on screen
                if (r.r < -50 || r.l > 2210 || r.b < -50 || r.t > 3890) continue;
                var op = 100;
                try { op = ly.property("ADBE Transform Group").property("ADBE Opacity").valueAtTime(t, false); } catch (e) {}
                if (op < 1) continue;
                var tdp = null;
                try { tdp = ly.property("ADBE Text Properties").property("ADBE Text Document"); } catch (e2) {}
                var s = "  L" + k + " '" + ly.name + "' en=" + ly.enabled + " op=" + op.toFixed(0);
                if (tdp) {
                    var v = tdp.valueAtTime(t, false);
                    s += "\n     text=\"" + canon(v.text) + "\" size=" + v.fontSize.toFixed(1) +
                         " lead=" + v.leading.toFixed(1) + " just=" + v.justification +
                         " box=" + v.boxText + (v.boxText ? (" boxW=" + v.boxTextSize[0].toFixed(1)) : "");
                }
                s += "\n     rect l=" + r.l.toFixed(1) + " t=" + r.t.toFixed(1) + " r=" + r.r.toFixed(1) +
                     " b=" + r.b.toFixed(1) + " cx=" + r.cx.toFixed(1) + " cy=" + r.cy.toFixed(1);
                log(s);
            }
        }

        // vector contents of every 'Button shape' in this comp
        log("\n########## Button shape vector contents ##########");
        for (var k2 = 1; k2 <= comp.numLayers; k2++) {
            var L = comp.layer(k2);
            if (!/Button shape/i.test(L.name)) continue;
            log("\n-- L" + k2 + " '" + L.name + "' scale=" +
                L.property("ADBE Transform Group").property("ADBE Scale").value[0].toFixed(2) +
                " scaleKeys=" + L.property("ADBE Transform Group").property("ADBE Scale").numKeys +
                " posKeys=" + L.property("ADBE Transform Group").property("ADBE Position").numKeys +
                " parent=" + (L.parent ? L.parent.name : "none"));
            var vg = null;
            try { vg = L.property("ADBE Root Vectors Group"); } catch (e3) {}
            if (vg) walkVec(vg, "  ", 0);
            else log("   (not a shape layer)");
        }
    } catch (err) {
        log("ERROR: " + err.toString() + " @line " + (err.line || "?"));
    }
    var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w"); fo.write(res.join("\n")); fo.close();
    var d = new File(out + ".done"); d.open("w"); d.write("1"); d.close();
})();
