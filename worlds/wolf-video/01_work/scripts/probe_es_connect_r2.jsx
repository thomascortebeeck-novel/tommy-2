// probe_es_connect_r2.jsx - state probe for the 4 un-approved ES CONNECT comps
// of feedback round 2. Measure before editing: every fix in this round is a
// font-size / line-break / spacing change, and the only honest source for the
// current values is the project itself.
//
// Sampled at each comment's OWN time (sourcePointToComp evaluates at the comp's
// current time, so a slide-in measured at t=0 is measured parked off-screen).
// Recurses ONE level into precomps, because the white-box paragraphs that
// Julissa asks to restore live inside them, not on the top level.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var FOLDER = REPO + "/00_source/aep_sources/" +
        "EN_WL_AMF_2026_360 Tree_Connect pillar Package/";
    var out = REPO + "/01_work/probe_es_connect_r2_out.txt";
    var res = [];
    function log(s) { res.push(s); }

    function canon(s) {
        s = String(s === null || s === undefined ? "" : s);
        var o = "", parts = s.replace(/\x03/g, "\r").split("\r");
        for (var i = 0; i < parts.length; i++)
            o += (i ? " / " : "") + parts[i].replace(/^\s+|\s+$/g, "");
        return o.replace(/^\s+|\s+$/g, "");
    }
    function runsOf(v) {
        var runs = [], n = v.text.length, i = 0;
        if (n === 0) return runs;
        while (i < n) {
            var st = v.characterRange(i, i + 1);
            var fs = st.fontSize, fnt = st.font, j = i + 1;
            while (j < n) {
                var s2 = v.characterRange(j, j + 1);
                if (s2.fontSize !== fs || s2.font !== fnt) break;
                j++;
            }
            runs.push({ from: i, to: j, size: fs, font: fnt });
            i = j;
        }
        return runs;
    }
    function rect(ly, t) {
        var r;
        try { r = ly.sourceRectAtTime(t, false); } catch (e) { return null; }
        if (!r) return null;
        try {
            var p1 = ly.sourcePointToComp([r.left, r.top]);
            var p2 = ly.sourcePointToComp([r.left + r.width, r.top + r.height]);
            return { l: Math.min(p1[0], p2[0]), t: Math.min(p1[1], p2[1]),
                     r: Math.max(p1[0], p2[0]), b: Math.max(p1[1], p2[1]) };
        } catch (e2) { return null; }
    }
    function findComp(name) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === name) return it;
        }
        return null;
    }
    function dump(host, i, t, pad) {
        var ly = host.layer(i);
        var td = null;
        try { td = ly.property("ADBE Text Properties").property("ADBE Text Document"); } catch (e) {}
        var pos = null;
        try { pos = ly.property("ADBE Transform Group").property("ADBE Position"); } catch (e2) {}
        var isKey = pos && pos.numKeys > 0;
        var line = pad + "L" + i + " '" + ly.name + "' en=" + ly.enabled +
                   (ly.source instanceof CompItem ? " [PRECOMP " + ly.source.name + "]" : "");
        if (td) {
            var v = td.value;
            var rs = runsOf(v), rp = [];
            for (var k = 0; k < rs.length; k++)
                rp.push(rs[k].from + "-" + rs[k].to + ":" + rs[k].size.toFixed(2) + "/" + rs[k].font);
            line += "\n" + pad + "   text=\"" + canon(v.text) + "\"";
            line += "\n" + pad + "   runs=[" + rp.join(", ") + "] lead=" + v.leading.toFixed(2) +
                    " just=" + v.justification + " box=" + v.boxText;
            if (v.boxText) line += " boxSize=[" + v.boxTextSize[0].toFixed(1) + "," + v.boxTextSize[1].toFixed(1) + "]";
        }
        if (pos) line += "\n" + pad + "   pos=[" + pos.value[0].toFixed(1) + "," + pos.value[1].toFixed(1) +
                         "] keys=" + (isKey ? pos.numKeys : 0);
        var c = rect(ly, t);
        if (c) line += "\n" + pad + "   rect l=" + c.l.toFixed(1) + " t=" + c.t.toFixed(1) +
                       " r=" + c.r.toFixed(1) + " b=" + c.b.toFixed(1) +
                       " w=" + (c.r - c.l).toFixed(1) + " h=" + (c.b - c.t).toFixed(1);
        log(line);
        // one level down, only where there is text to find
        if (ly.source instanceof CompItem) {
            var sub = ly.source;
            for (var si = 1; si <= sub.numLayers; si++) {
                var sl = sub.layer(si), std = null;
                try { std = sl.property("ADBE Text Properties").property("ADBE Text Document"); } catch (e3) {}
                if (std) dump(sub, si, Math.min(t, sub.duration - 0.01), pad + "      ");
            }
        }
    }

    try {
        var want = "ES_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) {
            // The open project is saved (no '*' in the AE title), so discarding
            // is safe. PROMPT_TO_SAVE_CHANGES would raise a modal and wedge every
            // later -r invocation, which has cost ~50 min on this machine before.
            try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC) {}
            app.open(new File(FOLDER + want));
        }
        log("project=" + decodeURI(app.project.file.name));

        var P = "ES_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_";
        var targets = [
            { c: "API Feed_3",       fr: [74] },
            { c: "Range Analyzer_4", fr: [101] },
            { c: "TecDoc_4",         fr: [188, 377] },
            { c: "TecDoc_5",         fr: [128, 297] }
        ];
        for (var ti = 0; ti < targets.length; ti++) {
            var tg = targets[ti], comp = findComp(P + tg.c);
            log("\n===== " + tg.c + " =====");
            if (!comp) { log("COMP NOT FOUND"); continue; }
            log("duration=" + comp.duration.toFixed(2) + "s fps=" + comp.frameRate +
                " size=" + comp.width + "x" + comp.height);
            for (var fi = 0; fi < tg.fr.length; fi++) {
                var t = tg.fr[fi] / comp.frameRate;
                if (t > comp.duration - 0.01) t = comp.duration - 0.01;
                comp.time = t;   // sourcePointToComp reads the CURRENT time
                log("\n-- at f" + tg.fr[fi] + " (t=" + t.toFixed(2) + "s) --");
                for (var li = 1; li <= comp.numLayers; li++) dump(comp, li, t, "  ");
            }
        }
    } catch (err) {
        log("ERROR: " + err.toString() + " @line " + (err.line || "?"));
    }
    // ALWAYS write the file - an uncaught throw that writes nothing opens a
    // modal and silently blocks every later script.
    var f = new File(out);
    f.encoding = "UTF-8";
    f.open("w");
    f.write(res.join("\n"));
    f.close();
    var d = new File(out + ".done");
    d.open("w"); d.write("1"); d.close();
})();
