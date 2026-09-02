// dump_bounds_enable.jsx - every layer's COMP-SPACE ink rect, at the frames
// ENABLE reviewers actually commented on, for ALL SIX languages in ONE session.
//
// Getting AE up is the fragile step on this machine, so pay it once: this opens
// each delivered {LANG}_WL_AMF_2026_360 Tree_Enable pillar.aep in turn and
// writes that language's bounds before moving on. A crash therefore costs the
// language in flight, not the batch.
//
// READ ONLY. It opens projects and moves the time cursor; it never edits and
// never saves. (comp.time is a view property, not project data - but if AE ever
// asks to save on the next open, the answer is NO.)
//
// Reads  01_work/enable_annotation_times.json   {LANG: {comp: [frame, ...]}}
// Writes 01_work/{lang}_enable_layer_bounds.json
//          {comp: {frame: [{i, name, on, text, l, t, r, b}, ...]}}
//
// Two things it must get right, both learned on CONNECT:
//   * measure at the COMMENT'S OWN FRAME - these are animated reveals.
//   * sourceRectAtTime is in LAYER space and has to be pushed through the whole
//     parent chain to reach comp px, which is what the drawing coords are in.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var FOLDER = REPO + "/00_source/aep_sources/" +
        "EN_WL_AMF_2026_360 Tree_Enable pillar folder/";
    var out = REPO + "/01_work/dump_bounds_enable_out.txt";
    var src = REPO + "/01_work/enable_annotation_times.json";
    var res = [];
    function log(s) { res.push(s); }
    function flush() {
        try {
            var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w");
            fo.write(res.join("\n")); fo.close();
        } catch (e) {}
    }
    function J(s) {
        s = String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"')
            .replace(/\r/g, "\\r").replace(/\n/g, "\\n").replace(/\t/g, "\\t");
        var o = "";
        for (var i = 0; i < s.length; i++) {
            var c = s.charCodeAt(i);
            o += (c < 32 || c > 126) ? ("\\u" + ("000" + c.toString(16)).slice(-4)) : s.charAt(i);
        }
        return '"' + o + '"';
    }
    // One layer's ink rect in OUTER comp px. `host` is null for a top-level
    // layer; for a layer inside a precomp it is the layer that hosts that
    // precomp, and the point is pushed through BOTH transforms - a layer at
    // 201 % inside a parent at 49.7 % makes inner px and comp px different
    // things, which cost three passes on CONNECT.
    function emit(acc, comp, ly, idx, tSec, key, host) {
        var t = tSec;
        if (host) { t = tSec - host.startTime; }
        var tCheck = t;
        var r;
        try { r = ly.sourceRectAtTime(t, false); } catch (e) { return 0; }
        if (!r || (r.width === 0 && r.height === 0)) return 0;
        var p1, p2;
        try {
            p1 = ly.sourcePointToComp([r.left, r.top]);
            p2 = ly.sourcePointToComp([r.left + r.width, r.top + r.height]);
            if (host) {
                p1 = host.sourcePointToComp(p1);
                p2 = host.sourcePointToComp(p2);
            }
        } catch (e2) { return 0; }
        var l = Math.min(p1[0], p2[0]), rr = Math.max(p1[0], p2[0]);
        var tp_ = Math.min(p1[1], p2[1]), b = Math.max(p1[1], p2[1]);
        var txt = "";
        try {
            var tp = ly.property("ADBE Text Properties");
            if (tp) txt = tp.property("ADBE Text Document").value.text;
        } catch (e3) {}
        var on = ly.enabled && (!host || host.enabled);
        acc.push("{" +
            '"i":' + idx +
            ',"key":' + J(key) +
            ',"name":' + J(ly.name) +
            ',"on":' + (on ? "true" : "false") +
            ',"nested":' + (host ? "true" : "false") +
            // A layer OUTSIDE its in/out range still measures a rect, so a
            // triage that ignores this "fixes" a block nobody can see at that
            // frame - and mis-centres the one they can.
            ',"in":' + ly.inPoint.toFixed(3) + ',"out":' + ly.outPoint.toFixed(3) +
            ',"vis":' + ((tCheck >= ly.inPoint - 0.001 && tCheck <= ly.outPoint + 0.001)
                         ? "true" : "false") +
            ',"text":' + J(txt.substring(0, 120)) +
            ',"l":' + l.toFixed(1) + ',"t":' + tp_.toFixed(1) +
            ',"r":' + rr.toFixed(1) + ',"b":' + b.toFixed(1) + "}");
        return 1;
    }
    function findComp(name) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === name) return it;
        }
        return null;
    }
    try {
        var f = new File(src); f.encoding = "UTF-8"; f.open("r");
        var raw = f.read(); f.close();
        var all = eval("(" + raw + ")");     // ExtendScript has no JSON.parse

        // optional filter: re-measuring ONE language after an edit round costs
        // ~1 min instead of ~8, and the verify loop runs several rounds
        var only = null;
        var onlyF = new File(REPO + "/01_work/enable_bounds_only.txt");
        if (onlyF.exists) {
            onlyF.open("r"); only = "," + onlyF.read().replace(/\s/g, "") + ","; onlyF.close();
        }
        for (var LANG in all) {
            if (!all.hasOwnProperty(LANG)) continue;
            if (only && only.indexOf("," + LANG + ",") < 0) continue;
            var times = all[LANG];
            try {
                // EN is the design reference: "EN's own ink is the bound" is the
                // rule every containment fix here is judged against, so the EN
                // master is dumped alongside the six languages.
                var want = (LANG === "EN") ? "WL_AMF_2026_360 Tree_Enable pillar.aep"
                                           : (LANG + "_WL_AMF_2026_360 Tree_Enable pillar.aep");
                var pf = app.project.file;
                if (!pf || decodeURI(pf.name) !== want) {
                    app.open(new File(FOLDER + want));
                }
                var parts = [];
                var nComp = 0, nRect = 0, nMiss = 0;
                for (var compName in times) {
                    if (!times.hasOwnProperty(compName)) continue;
                    var c = findComp(compName);
                    if (!c) { log("MISSING COMP " + LANG + " " + compName); nMiss++; continue; }
                    nComp++;
                    var frames = times[compName];
                    var fparts = [];
                    for (var fi = 0; fi < frames.length; fi++) {
                        var fr = frames[fi];
                        var tSec = fr / c.frameRate;
                        c.time = tSec;
                        var lparts = [];
                        for (var li = 1; li <= c.numLayers; li++) {
                            var ly = c.layer(li);
                            nRect += emit(lparts, c, ly, li, tSec, "L" + li, null);
                            // One level down. Half the benefit lists on ENABLE live
                            // in a "*_Benefits_EN" precomp, so a top-level-only dump
                            // reports the precomp as one opaque rect and every
                            // "align this bullet to its icon" note stays unresolved.
                            var srcC = ly.source;
                            if (srcC instanceof CompItem && ly.enabled) {
                                for (var si = 1; si <= srcC.numLayers; si++) {
                                    nRect += emit(lparts, srcC, srcC.layer(si), si, tSec,
                                                  srcC.name + "|L" + si, ly);
                                }
                            }
                        }
                        fparts.push(J(String(fr)) + ":[" + lparts.join(",") + "]");
                    }
                    parts.push(J(compName) + ":{" + fparts.join(",") + "}");
                }
                var dst = REPO + "/01_work/" + LANG.toLowerCase() + "_enable_layer_bounds.json";
                var o = new File(dst); o.encoding = "UTF-8"; o.open("w");
                o.write("{" + parts.join(",") + "}"); o.close();
                log("BOUNDS " + LANG + " " + nComp + " comps, " + nRect +
                    " layer rects, " + nMiss + " comps missing -> " + dst);
            } catch (eL) {
                log("ERROR " + LANG + " " + eL.toString() + " line " + eL.line);
            }
            flush();        // per-language, so a later crash keeps this evidence
        }
    } catch (eAll) { log("ERROR " + eAll.toString() + " line " + eAll.line); }
    flush();
    try {
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
