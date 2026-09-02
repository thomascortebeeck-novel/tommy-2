// probe_de_rt2_keys.jsx - the pill's Size keyframes and which label each one
// belongs to. L36 'Button shape' carries 4 keys on ADBE Vector Rect Size, so a
// blanket rescale would move the three labels nobody commented on. Find the key
// that covers the VIN window, and only that one.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var out = REPO + "/01_work/probe_de_rt2_keys_out.txt";
    var res = [];
    function log(s) { res.push(s); }
    var P = "DE_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_";
    function findComp(n) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === n) return it;
        }
        return null;
    }
    function rectAt(ly, comp, t) {
        comp.time = t;
        var rr = ly.sourceRectAtTime(t, false);
        var p1 = ly.sourcePointToComp([rr.left, rr.top]);
        var p2 = ly.sourcePointToComp([rr.left + rr.width, rr.top + rr.height]);
        return { l: Math.min(p1[0], p2[0]), r: Math.max(p1[0], p2[0]),
                 t: Math.min(p1[1], p2[1]), b: Math.max(p1[1], p2[1]),
                 w: Math.abs(p2[0] - p1[0]), h: Math.abs(p2[1] - p1[1]) };
    }
    try {
        var want = "DE_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) {
            try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC) {}
            app.open(new File(REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/" + want));
        }
        var comp = findComp(P + "Reco Tool_2");
        var fps = comp.frameRate;
        log("project=" + decodeURI(app.project.file.name) + " fps=" + fps + " dur=" + comp.duration.toFixed(2));

        var L36 = comp.layer(36);
        log("\n-- L36 '" + L36.name + "'");
        var sz = L36.property("ADBE Root Vectors Group").property(1)
                    .property("ADBE Vectors Group").property(1)
                    .property("ADBE Vector Rect Size");
        log("   Size keys=" + sz.numKeys);
        for (var k = 1; k <= sz.numKeys; k++) {
            var kt = sz.keyTime(k), kv = sz.keyValue(k);
            log("   key" + k + " t=" + kt.toFixed(3) + "s f=" + Math.round(kt * fps) +
                " value=[" + kv[0].toFixed(1) + "," + kv[1].toFixed(1) + "]");
        }

        // opacity windows of the four labels that share this pill
        var LBL = [[32, "Kennzeichen"], [33, "Fahrzeug-Ident"], [34, "Manuelle Auswahl"], [35, "Dropdown"]];
        log("\n-- label opacity windows (frames where opacity > 50)");
        for (var i = 0; i < LBL.length; i++) {
            var ly = comp.layer(LBL[i][0]);
            var op = ly.property("ADBE Transform Group").property("ADBE Opacity");
            var on = [], was = false;
            for (var f = 0; f <= Math.floor(comp.duration * fps); f += 2) {
                var v = op.valueAtTime(f / fps, false) > 50;
                if (v && !was) on.push("[" + f);
                if (!v && was) on[on.length - 1] += ".." + f + "]";
                was = v;
            }
            if (was) on[on.length - 1] += ".." + Math.floor(comp.duration * fps) + "]";
            log("   L" + LBL[i][0] + " " + LBL[i][1] + ": " + (on.join(" ") || "never"));
        }

        // pill + VIN label geometry across the VIN window
        log("\n-- pill vs VIN label across frames");
        var FR = [160, 170, 180, 190, 200, 210];
        for (var j = 0; j < FR.length; j++) {
            var t = FR[j] / fps;
            var rp = rectAt(L36, comp, t), rv = rectAt(comp.layer(33), comp, t);
            log("   f" + FR[j] + " pill l=" + rp.l.toFixed(1) + " t=" + rp.t.toFixed(1) +
                " r=" + rp.r.toFixed(1) + " b=" + rp.b.toFixed(1) + " w=" + rp.w.toFixed(1) + " h=" + rp.h.toFixed(1) +
                " | VIN l=" + rv.l.toFixed(1) + " t=" + rv.t.toFixed(1) + " r=" + rv.r.toFixed(1) +
                " b=" + rv.b.toFixed(1));
        }
        // and the three siblings' padding inside the same pill, for the target
        log("\n-- sibling label padding in the same pill");
        var SIB = [[32, 150], [34, 250], [35, 330]];
        for (var s = 0; s < SIB.length; s++) {
            var ts = SIB[s][1] / fps;
            var rp2 = rectAt(L36, comp, ts), rl = rectAt(comp.layer(SIB[s][0]), comp, ts);
            log("   L" + SIB[s][0] + " @f" + SIB[s][1] + " pill w=" + rp2.w.toFixed(1) + " h=" + rp2.h.toFixed(1) +
                " text w=" + rl.w.toFixed(1) + " padX=" + ((rp2.w - rl.w) / 2).toFixed(1) +
                " padTop=" + (rl.t - rp2.t).toFixed(1) + " padBot=" + (rp2.b - rl.b).toFixed(1));
        }
    } catch (err) {
        log("ERROR: " + err.toString() + " @line " + (err.line || "?"));
    }
    var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w"); fo.write(res.join("\n")); fo.close();
    var d = new File(out + ".done"); d.open("w"); d.write("1"); d.close();
})();
