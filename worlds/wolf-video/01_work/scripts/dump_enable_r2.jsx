// dump_enable_r2.jsx - dump every text layer of the round-2 in-scope comps.
//
// Reads  01_work/enable_dump_job.json
//          {"aep":"DE_WL_AMF_2026_360 Tree_Enable pillar.aep",
//           "comps":["DE_..._PTA_1", ...], "out":"01_work/dump_DE_cur.json"}
// Writes that out file: one record per text layer, plus one level into any
// precomp layer (the headers live there), with the usage count that decides
// whether editing it would touch an approved comp.
//
// Why a dump and not a probe: authoring a word-preserving rebreak needs the
// EXACT current string, and the round-1 regression happened because the plan
// was written against text nobody had re-read. Dump first, author second.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var FOLDER = REPO + "/00_source/aep_sources/" +
        "EN_WL_AMF_2026_360 Tree_Enable pillar folder/";
    var jobFile = REPO + "/01_work/enable_dump_job.json";
    var res = [];
    function J(v) {
        if (v === null || v === undefined) return "null";
        var t = typeof v;
        if (t === "number") return isFinite(v) ? String(v) : "null";
        if (t === "boolean") return v ? "true" : "false";
        if (t === "string") {
            var o = "", c, i;
            for (i = 0; i < v.length; i++) {
                c = v.charAt(i);
                var n = v.charCodeAt(i);
                if (c === '"') o += '\\"';
                else if (c === "\\") o += "\\\\";
                else if (n === 13) o += "\\r";
                else if (n === 10) o += "\\n";
                else if (n === 9) o += "\\t";
                else if (n < 32 || n > 126) {
                    var h = n.toString(16);
                    while (h.length < 4) h = "0" + h;
                    o += "\\u" + h;
                } else o += c;
            }
            return '"' + o + '"';
        }
        if (v instanceof Array) {
            var a = [];
            for (i = 0; i < v.length; i++) a.push(J(v[i]));
            return "[" + a.join(",") + "]";
        }
        var p = [];
        for (var k in v) { if (v.hasOwnProperty(k)) p.push(J(k) + ":" + J(v[k])); }
        return "{" + p.join(",") + "}";
    }
    function findComp(name) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === name) return it;
        }
        return null;
    }
    function usedBy(item) {
        var n = 0;
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (!(it instanceof CompItem)) continue;
            for (var L = 1; L <= it.numLayers; L++) {
                if (it.layer(L).source === item) { n++; break; }
            }
        }
        return n;
    }
    function runsOf(v) {
        var runs = [], n = v.text.length, i = 0;
        while (i < n) {
            var st = v.characterRange(i, i + 1);
            var fs = st.fontSize, fnt = st.font, j = i + 1;
            while (j < n) {
                var s2 = v.characterRange(j, j + 1);
                if (s2.fontSize !== fs || s2.font !== fnt) break;
                j++;
            }
            var col = null;
            try {
                var c0 = st.fillColor;
                col = [Math.round(c0[0] * 1000) / 1000, Math.round(c0[1] * 1000) / 1000,
                       Math.round(c0[2] * 1000) / 1000];
            } catch (eC) { col = null; }
            runs.push({ from: i, to: j, size: Math.round(fs * 100) / 100, font: fnt,
                        color: col });
            i = j;
        }
        return runs;
    }
    function dumpLayers(comp, prefix, into) {
        for (var L = 1; L <= comp.numLayers; L++) {
            var ly = comp.layer(L), td = null;
            try { td = ly.property("ADBE Text Properties").property("ADBE Text Document"); }
            catch (e) { td = null; }
            var src = ly.source;
            if (td) {
                var v = td.value;
                var pos = ly.property("ADBE Transform Group").property("ADBE Position");
                var rec = {
                    key: prefix + "L" + L,
                    name: ly.name,
                    enabled: ly.enabled,
                    text: v.text,
                    fontSize: Math.round(v.fontSize * 100) / 100,
                    font: v.font,
                    boxText: v.boxText ? true : false,
                    pos: [Math.round(pos.value[0] * 10) / 10,
                          Math.round(pos.value[1] * 10) / 10],
                    posKeys: pos.numKeys,
                    matte: ly.trackMatteType !== TrackMatteType.NO_TRACK_MATTE,
                    runs: runsOf(v)
                };
                // rendered ink box, same space as the ICON records above, so
                // "centre this on its icon" becomes arithmetic
                try {
                    var tr = ly.sourceRectAtTime(comp.time, false);
                    rec.rect = [Math.round(tr.left), Math.round(tr.top),
                                Math.round(tr.width), Math.round(tr.height)];
                    var ta = ly.property("ADBE Transform Group")
                               .property("ADBE Anchor Point").value;
                    rec.anchor = [Math.round(ta[0] * 10) / 10, Math.round(ta[1] * 10) / 10];
                } catch (eT) {}
                try { if (v.boxText) rec.boxSize = [Math.round(v.boxTextSize[0]),
                                                   Math.round(v.boxTextSize[1])]; }
                catch (eB) {}
                try { rec.leading = Math.round(v.leading * 100) / 100; } catch (eL) {}
                into.push(rec);
            } else if (src instanceof CompItem && src.name === "WL_ICON_Checkmark") {
                // The checkmark icons are what the reviewer means by "aligned to
                // the middle of the icon". Their comp-space centre is the only
                // thing that makes those notes measurable instead of a guess,
                // and it cannot be read off a text layer.
                var tp = ly.property("ADBE Transform Group");
                var ap = tp.property("ADBE Anchor Point").value;
                var pp = tp.property("ADBE Position").value;
                var sc = tp.property("ADBE Scale").value;
                var r = null;
                try { r = ly.sourceRectAtTime(comp.time, false); } catch (eR) { r = null; }
                into.push({
                    key: "@ICON", index: L, name: ly.name, enabled: ly.enabled,
                    pos: [Math.round(pp[0] * 10) / 10, Math.round(pp[1] * 10) / 10],
                    anchor: [Math.round(ap[0] * 10) / 10, Math.round(ap[1] * 10) / 10],
                    scale: [Math.round(sc[0] * 10) / 10, Math.round(sc[1] * 10) / 10],
                    rect: r ? [Math.round(r.left), Math.round(r.top),
                               Math.round(r.width), Math.round(r.height)] : null
                });
            } else if (src instanceof CompItem && prefix === "") {
                // one level down - headers and benefit rows live in precomps
                var u = usedBy(src);
                into.push({ key: "@PRECOMP", name: src.name, usedBy: u, layerIndex: L });
                dumpLayers(src, src.name + "|", into);
            }
        }
    }
    var log = [];
    try {
        var f = new File(jobFile); f.encoding = "UTF-8"; f.open("r");
        var job = eval("(" + f.read() + ")"); f.close();
        var want = job.aep;
        if (!app.project.file || decodeURI(app.project.file.name) !== want) {
            try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC) {}
            app.open(new File(FOLDER + want));
        }
        var all = [];
        for (var c = 0; c < job.comps.length; c++) {
            var comp = findComp(job.comps[c]);
            if (!comp) { log.push("MISSING COMP " + job.comps[c]); continue; }
            var layers = [];
            dumpLayers(comp, "", layers);
            all.push({ comp: comp.name, width: comp.width, height: comp.height,
                       fps: Math.round(comp.frameRate * 100) / 100,
                       duration: comp.duration, layers: layers });
            log.push("ok " + comp.name + " (" + layers.length + " records)");
        }
        var fo = new File(REPO + "/" + job.out); fo.encoding = "UTF-8"; fo.open("w");
        fo.write(J({ aep: want, comps: all })); fo.close();
        log.push("WROTE " + job.out);
    } catch (eAll) { log.push("ERROR " + eAll.toString() + " line " + eAll.line); }
    try {
        var fl = new File(REPO + "/01_work/enable_dump_out.txt");
        fl.encoding = "UTF-8"; fl.open("w"); fl.write(log.join("\n")); fl.close();
        var dn = new File(REPO + "/01_work/enable_dump_out.txt.done");
        dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
