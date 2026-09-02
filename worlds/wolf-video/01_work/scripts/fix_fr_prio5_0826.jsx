// FR surgical fixes, part 5 (after test-frame review of parts 1-4):
// - AF_2 L5: new first line clips at the reveal-matte top edge -> move the
//   text DOWN INSIDE ITS BOX (boxTextPos.y), the layer itself does not move.
// - AF_3 L14: -123 was ~54px short of the delivered alignment -> -54 more.
// - AF_4 L8: still wraps to 5 narrow lines and its first line escapes the
//   banner: widen the box to the delivered 4-line wrap, then centre the text
//   block vertically on the banner shape behind it (equal padding, Thomas's
//   standard). Banner is located by geometry (smallest non-text layer whose
//   rect contains the text's centre), logged before use.
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/fix_fr_prio5_0826_out.txt";
    var res = [];
    var AEP = "C:/Users/ThomasCortebeeck/wolf-video/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/FR_WL_AMF_2026_360 Tree_Connect pillar.aep";
    function esc(s) { return ("" + s).replace(/\r/g, "\\r").replace(/\n/g, "\\n"); }
    function findComp(frag) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name.indexOf(frag) >= 0 && it.name.indexOf("CAT+DATA") >= 0) return it;
        }
        return null;
    }
    function tdoc(ly) { return ly.property("ADBE Text Properties").property("ADBE Text Document"); }
    function rectComp(ly, t) {
        ly.containingComp.time = t;
        var r = ly.sourceRectAtTime(t, false);
        var p1 = ly.sourcePointToComp([r.left, r.top]);
        var p2 = ly.sourcePointToComp([r.left + r.width, r.top + r.height]);
        return { left: Math.min(p1[0], p2[0]), right: Math.max(p1[0], p2[0]),
                 top: Math.min(p1[1], p2[1]), bottom: Math.max(p1[1], p2[1]) };
    }
    function bumpY(ly, dy) {
        var posP = ly.property("ADBE Transform Group").property("ADBE Position");
        if (posP.numKeys > 0) {
            for (var k = 1; k <= posP.numKeys; k++) {
                var kv = posP.keyValue(k);
                posP.setValueAtKey(k, kv.length > 2 ? [kv[0], kv[1] + dy, kv[2]] : [kv[0], kv[1] + dy]);
            }
            return "keys" + posP.numKeys;
        }
        var pv = posP.value;
        posP.setValue(pv.length > 2 ? [pv[0], pv[1] + dy, pv[2]] : [pv[0], pv[1] + dy]);
        return "static";
    }
    try {
        var needOpen = true;
        try { if (app.project && app.project.file && app.project.file.fsName.indexOf("FR_WL_AMF") >= 0) needOpen = false; } catch (eC) {}
        if (needOpen) app.open(new File(AEP));

        // ---- AF_2 L5: drop text 30 comp px inside the box ----
        var c2 = findComp("API Feed_2");
        var l5 = c2.layer(5);
        var sc5 = 1; try { sc5 = l5.property("ADBE Transform Group").property("ADBE Scale").value[0] / 100; } catch (eS) {}
        var p5 = tdoc(l5); var d5 = p5.value;
        var dyLocal = 30 / (sc5 || 1);
        d5.boxTextPos = [d5.boxTextPos[0], d5.boxTextPos[1] + dyLocal];
        // grow the box the same amount so line 2 keeps its room
        d5.boxTextSize = [d5.boxTextSize[0], d5.boxTextSize[1] + dyLocal];
        p5.setValue(d5);
        res.push("AF2 L5 boxTextPos.y +" + dyLocal.toFixed(1) + " local (30 comp)");

        // ---- AF_3 L14: 54 px further up ----
        var c3 = findComp("API Feed_3");
        res.push("AF3 L14 extra -54: " + bumpY(c3.layer(14), -54));

        // ---- AF_4 L8 ----
        var c4 = findComp("API Feed_4");
        var l8 = c4.layer(8);
        var T = 17.64;
        var p8 = tdoc(l8); var d8 = p8.value;
        var lead = d8.leading; if (!lead || lead <= 0) lead = d8.fontSize * 1.2;
        var msg = "boxW=" + Math.round(d8.boxTextSize[0]);
        for (var i = 0; i < 4; i++) {
            var r = l8.sourceRectAtTime(T, false);
            if (r.height <= lead * 4.6) { msg += " h=" + Math.round(r.height) + " ok"; break; }
            d8 = p8.value;
            var w = d8.boxTextSize[0], grow = Math.min(w * 0.15, 1750 - w);
            if (grow < 5) { msg += " AT-CAP"; break; }
            d8.boxTextSize = [w + grow, d8.boxTextSize[1]];
            d8.boxTextPos = [d8.boxTextPos[0] - grow / 2, d8.boxTextPos[1]];
            p8.setValue(d8);
            msg += " widen->" + Math.round(w + grow);
        }
        res.push("AF4 L8 wrap: " + msg);
        // find the banner behind it
        var tr = rectComp(l8, T);
        var cx = (tr.left + tr.right) / 2, cy = (tr.top + tr.bottom) / 2;
        var banner = null, bRect = null, bArea = 1e12;
        for (var L = 1; L <= c4.numLayers; L++) {
            if (L === 8) continue;
            var ly = c4.layer(L);
            var isText = false;
            try { isText = ly.property("ADBE Text Properties").property("ADBE Text Document") !== null; } catch (eT) {}
            if (isText) continue;
            if (!ly.enabled) continue;
            var rr = null;
            try { rr = rectComp(ly, T); } catch (eR) { continue; }
            var wR = rr.right - rr.left, hR = rr.bottom - rr.top;
            if (wR < 1000 || wR > 2100 || hR < 300 || hR > 1400) continue;
            if (cx < rr.left || cx > rr.right || cy < rr.top || cy > rr.bottom) continue;
            var area = wR * hR;
            if (area < bArea) { bArea = area; banner = ly; bRect = rr; }
        }
        if (banner) {
            res.push("AF4 banner = L" + banner.index + " '" + esc(banner.name).substr(0, 25) + "' rect "
                + Math.round(bRect.left) + "," + Math.round(bRect.top) + ".." + Math.round(bRect.right) + "," + Math.round(bRect.bottom));
            var tr2 = rectComp(l8, T);
            var dy = ((bRect.top + bRect.bottom) / 2) - ((tr2.top + tr2.bottom) / 2);
            res.push("AF4 L8 centre shift " + Math.round(dy) + ": " + bumpY(l8, dy));
            var tr3 = rectComp(l8, T);
            res.push("AF4 L8 final text " + Math.round(tr3.top) + ".." + Math.round(tr3.bottom)
                + " in banner " + Math.round(bRect.top) + ".." + Math.round(bRect.bottom));
        } else res.push("AF4 banner NOT FOUND - no shift applied");

        app.project.save();
        res.push("SAVED");
    } catch (eAll) { res.push("ERROR " + eAll.toString()); }
    try {
        var f2 = new File(out); f2.encoding = "UTF-8"; f2.open("w");
        f2.write(res.join("\n")); f2.close();
        var d9 = new File(out + ".done"); d9.open("w"); d9.write("done"); d9.close();
    } catch (eW) {}
})();
