// dump_layer_bounds.jsx - every layer's COMP-SPACE ink rect, at the frames
// reviewers actually drew on.
//
// Purpose: a Frame.io drawing gives a box in comp pixels but says nothing about
// WHICH layer it covers. Intersect that box with these rects and the comment
// resolves to a layer index and its text - which is the whole triage problem
// for the 688 drawn comments on this project.
//
// Reads  01_work/{lang}_annotation_times.json   {comp: [frame, ...]}
// Writes 01_work/{lang}_layer_bounds.json
//          {comp: {frame: [{i, name, on, text, l, t, r, b}, ...]}}
//
// Two things it must get right, both learned the hard way here:
//   * measure at the COMMENT'S OWN FRAME. These are animated reveals; a layer
//     mid slide-in sits nowhere near where the reviewer saw it.
//   * sourceRectAtTime is in LAYER space. It has to be pushed through the
//     layer's transform (and every parent's) to reach comp pixels, which is
//     what the drawing coordinates are in. API Feed_3 cost three passes today
//     precisely because a layer at 201 % under a parent at 49.7 % makes layer
//     px and comp px different things.
(function () {
    var LANG = "%%LANG%%";
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var out = REPO + "/01_work/dump_bounds_" + LANG.toLowerCase() + "_out.txt";
    var dst = REPO + "/01_work/" + LANG.toLowerCase() + "_layer_bounds.json";
    var src = REPO + "/01_work/" + LANG.toLowerCase() + "_annotation_times.json";
    var res = [];
    function log(s) { res.push(s); }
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
    function findComp(sub) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name.indexOf(sub) >= 0) return it;
        }
        return null;
    }
    try {
        var want = LANG + "_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) {
            app.open(new File(REPO + "/00_source/aep_sources/" +
                "EN_WL_AMF_2026_360 Tree_Connect pillar Package/" + want));
        }

        var f = new File(src); f.open("r"); var raw = f.read(); f.close();
        // ExtendScript has no JSON.parse either - eval the object literal
        var times = eval("(" + raw + ")");

        var parts = [];
        var nComp = 0, nRect = 0;
        for (var compName in times) {
            if (!times.hasOwnProperty(compName)) continue;
            var c = findComp("CAT+DATA_" + compName);
            if (!c) { log("MISSING COMP " + compName); continue; }
            nComp++;
            var frames = times[compName];
            var fparts = [];
            for (var fi = 0; fi < frames.length; fi++) {
                var fr = frames[fi];
                c.time = fr / c.frameRate;
                var lparts = [];
                for (var li = 1; li <= c.numLayers; li++) {
                    var ly = c.layer(li);
                    var r;
                    try { r = ly.sourceRectAtTime(c.time, false); } catch (e) { continue; }
                    if (!r || (r.width === 0 && r.height === 0)) continue;
                    // layer space -> comp space, through the whole parent chain
                    var p1, p2;
                    try {
                        p1 = ly.sourcePointToComp([r.left, r.top]);
                        p2 = ly.sourcePointToComp([r.left + r.width, r.top + r.height]);
                    } catch (e2) { continue; }
                    var l = Math.min(p1[0], p2[0]), rr = Math.max(p1[0], p2[0]);
                    var t = Math.min(p1[1], p2[1]), b = Math.max(p1[1], p2[1]);
                    var txt = "";
                    try {
                        var tp = ly.property("ADBE Text Properties");
                        if (tp) txt = tp.property("ADBE Text Document").value.text;
                    } catch (e3) {}
                    lparts.push("{" +
                        '"i":' + li +
                        ',"name":' + J(ly.name) +
                        ',"on":' + (ly.enabled ? "true" : "false") +
                        ',"text":' + J(txt.substring(0, 90)) +
                        ',"l":' + l.toFixed(1) + ',"t":' + t.toFixed(1) +
                        ',"r":' + rr.toFixed(1) + ',"b":' + b.toFixed(1) + "}");
                    nRect++;
                }
                fparts.push(J(String(fr)) + ":[" + lparts.join(",") + "]");
            }
            parts.push(J(compName) + ":{" + fparts.join(",") + "}");
        }
        var o = new File(dst); o.encoding = "UTF-8"; o.open("w");
        o.write("{" + parts.join(",") + "}"); o.close();
        log("BOUNDS " + nComp + " comps, " + nRect + " layer rects -> " + dst);
    } catch (eAll) { log("ERROR " + eAll.toString() + " line " + eAll.line); }
    try {
        var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w");
        fo.write(res.join("\n")); fo.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
