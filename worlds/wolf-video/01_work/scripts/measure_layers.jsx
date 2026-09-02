// measure_layers.jsx - everything needed to DECIDE a layout fix, without guessing.
//
// A layout note ("text must fit inside the blue box", "3 lines not 2") cannot be
// actioned from the text dump: it needs the box the text sits in, the ink the
// text actually draws, and the transform chain between them. Those are the three
// things that have gone wrong on this project before:
//
//   * ink vs box - sourceRectAtTime on BOX text reports the BOX, not the ink, so
//     it can neither size text nor reveal a wrap. Ink is measured here on a
//     throwaway POINT-text layer.
//   * layer px vs comp px - API Feed_3 L10 sits at 201% under a parent at 49.7%,
//     so a 58 px move arrived as 29 px on screen. The parent scale is reported.
//   * the container is the EN BOX, never the comp edge. Sibling shape layers are
//     listed with their comp-space rects so the real container is visible.
//
// Reads  01_work/{lang}_measure_targets.json  [{comp, layer, frame}]
// Writes 01_work/{lang}_measure_out.json
(function () {
    var LANG = "%%LANG%%";
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var out = REPO + "/01_work/measure_" + LANG.toLowerCase() + "_out.txt";
    var dst = REPO + "/01_work/" + LANG.toLowerCase() + "_measure_out.json";
    var src = REPO + "/01_work/" + LANG.toLowerCase() + "_measure_targets.json";
    var res = [], parts = [];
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
    function stOf(ly) {
        try { return ly.property("ADBE Text Properties").property("ADBE Text Document"); }
        catch (e) { return null; }
    }
    function resolve(comp, key) {
        var host = comp, rest = key, bar = key.indexOf("|");
        if (bar >= 0) {
            var pname = key.substring(0, bar); rest = key.substring(bar + 1); host = null;
            for (var L = 1; L <= comp.numLayers; L++) {
                var s = comp.layer(L).source;
                if (s instanceof CompItem && s.name === pname) { host = s; break; }
            }
            if (!host) return null;
        }
        var m = rest.match(/^L(\d+)/);
        if (!m) return null;
        var i = parseInt(m[1], 10);
        if (i < 1 || i > host.numLayers) return null;
        return { host: host, layer: host.layer(i) };
    }
    // ink of a string at a given font/size, measured on a POINT-text layer
    function inkOf(comp, str, font, size) {
        var tmp = comp.layers.addText(str);
        try {
            var td = stOf(tmp), v = td.value;
            // Do NOT touch v.boxText here. addText() already makes POINT text,
            // and assigning boxText throws - which returned -1 for every line,
            // and the line-fit checker read -1 as "nothing to report" and passed
            // 33 lines it had never actually measured.
            v.font = font; v.fontSize = size; v.text = str;
            td.setValue(v);
            var r = tmp.sourceRectAtTime(0, false);
            return { w: r.width, h: r.height, err: "" };
        } catch (e) { return { w: -1, h: -1, err: e.toString() }; }
        finally { try { tmp.remove(); } catch (e2) {} }
    }
    function chainScale(ly) {
        var s = 1.0, cur = ly, guard = 0;
        while (cur && guard++ < 12) {
            try { s *= (cur.property("ADBE Transform Group").property("ADBE Scale").value[0] / 100.0); }
            catch (e) {}
            cur = cur.parent;
        }
        return s;
    }
    try {
        var want = LANG + "_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) {
            try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC) {}
            app.open(new File(REPO + "/00_source/aep_sources/" +
                "EN_WL_AMF_2026_360 Tree_Connect pillar Package/" + want));
        }
        var f = new File(src); f.encoding = "UTF-8"; f.open("r");
        var targets = eval("(" + f.read() + ")"); f.close();

        for (var t = 0; t < targets.length; t++) {
            var T = targets[t];
            var comp = findComp("CAT+DATA_" + T.comp);
            if (!comp) { log("MISSING comp " + T.comp); continue; }
            var r = resolve(comp, T.layer);
            if (!r) { log("MISSING layer " + T.comp + " " + T.layer); continue; }
            var ly = r.layer, td = stOf(ly);
            if (!td) { log("NOT TEXT " + T.comp + " " + T.layer); continue; }
            var time = (T.frame || 0) / comp.frameRate;
            r.host.time = time;
            var v = td.value;
            var txt = String(v.text || "");
            var lines = txt.replace(/\x03/g, "\r").split("\r");

            // per-line ink at the layer's own font/size
            var lw = [];
            for (var i = 0; i < lines.length; i++) {
                var ink = inkOf(r.host, lines[i] === "" ? " " : lines[i], v.font, v.fontSize);
                if (ink.w < 0) log("INK FAILED " + T.comp + " " + T.layer + ": " + ink.err);
                lw.push('{"line":' + J(lines[i]) + ',"inkW":' + ink.w.toFixed(1) + "}");
            }
            var rect = ly.sourceRectAtTime(time, false);
            var p1 = ly.sourcePointToComp([rect.left, rect.top]);
            var p2 = ly.sourcePointToComp([rect.left + rect.width, rect.top + rect.height]);

            // sibling non-text layers: the real container is one of these
            var sib = [];
            for (var L = 1; L <= r.host.numLayers; L++) {
                var o = r.host.layer(L);
                if (o === ly || !o.enabled || stOf(o)) continue;
                var rr;
                try { rr = o.sourceRectAtTime(time, false); } catch (e3) { continue; }
                if (!rr || rr.width === 0) continue;
                var q1, q2;
                try {
                    q1 = o.sourcePointToComp([rr.left, rr.top]);
                    q2 = o.sourcePointToComp([rr.left + rr.width, rr.top + rr.height]);
                } catch (e4) { continue; }
                sib.push("{" + '"i":' + L + ',"name":' + J(o.name) +
                    ',"l":' + Math.min(q1[0], q2[0]).toFixed(1) + ',"t":' + Math.min(q1[1], q2[1]).toFixed(1) +
                    ',"r":' + Math.max(q1[0], q2[0]).toFixed(1) + ',"b":' + Math.max(q1[1], q2[1]).toFixed(1) + "}");
            }
            parts.push("{" +
                '"comp":' + J(T.comp) + ',"layer":' + J(T.layer) + ',"frame":' + (T.frame || 0) +
                ',"text":' + J(txt) + ',"font":' + J(v.font) + ',"fontSize":' + v.fontSize.toFixed(2) +
                ',"boxText":' + (v.boxText ? "true" : "false") +
                ',"boxW":' + (v.boxText ? v.boxTextSize[0].toFixed(1) : "-1") +
                ',"boxH":' + (v.boxText ? v.boxTextSize[1].toFixed(1) : "-1") +
                ',"chainScale":' + chainScale(ly).toFixed(4) +
                ',"compL":' + Math.min(p1[0], p2[0]).toFixed(1) + ',"compT":' + Math.min(p1[1], p2[1]).toFixed(1) +
                ',"compR":' + Math.max(p1[0], p2[0]).toFixed(1) + ',"compB":' + Math.max(p1[1], p2[1]).toFixed(1) +
                ',"lines":[' + lw.join(",") + ']' +
                ',"siblings":[' + sib.join(",") + ']' +
                "}");
            log("measured " + T.comp + " " + T.layer + " f" + (T.frame || 0));
        }
        var o2 = new File(dst); o2.encoding = "UTF-8"; o2.open("w");
        o2.write("[" + parts.join(",") + "]"); o2.close();
        log("WROTE " + parts.length + " measurement(s) -> " + dst);
    } catch (eAll) { log("ERROR " + eAll.toString() + " line " + eAll.line); }
    try {
        var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w");
        fo.write(res.join("\n")); fo.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
