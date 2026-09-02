// fix_es_connect_r2.jsx - ES CONNECT feedback round 2, 7 comments, 4 comps.
// Surgical edits on the DELIVERED aep. Nothing here touches a comp or a layer
// that was not commented on.
//
// Derivations (see 01_work/ES_CONNECT_R2_EDITS.md for the frame measurements):
//  * Headline authored size is fontSize 140 / leading 150. Two independent
//    routes agree: API Feed_3 V1/V2 ink ratio 1.310 x 107.03 = 140.2, and
//    TecDoc_5's EN cap height 102 / current 81.4 = 1.253 x 111.92 = 140.2.
//    Restoring 140/150 reproduces V1's ink widths to the pixel (DOS 246->247,
//    FUNCIONALIDADES 1172->1172.6).
//  * Size differences between the two headline layers come from SCALE, not
//    fontSize: L4 layers are keyed 100->108 while TecDoc L5 layers are keyed
//    106.44->114.96. Same fontSize, 6.44% bigger render. That is the difference
//    Julissa reports on TecDoc_4, so it is fixed on Scale, not on fontSize.
//  * Body/paragraph targets come from LINE PITCH, never from cap height or from
//    sourceRect (which on box text reports the BOX, not the ink).
//
// Position shifts are self-calibrated: Position is parent-space (these layers
// are parented), so a delta in position units is NOT a delta in comp px. Probe
// +100, measure, apply the remainder.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var out = REPO + "/01_work/fix_es_connect_r2_out.txt";
    var res = [];
    function log(s) { res.push(s); }

    var P = "ES_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_";
    function findComp(n) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === n) return it;
        }
        return null;
    }
    function td(ly) {
        return ly.property("ADBE Text Properties").property("ADBE Text Document");
    }
    function rectC(ly, comp, t) {
        comp.time = t;
        var rr = ly.sourceRectAtTime(t, false);
        var p1 = ly.sourcePointToComp([rr.left, rr.top]);
        var p2 = ly.sourcePointToComp([rr.left + rr.width, rr.top + rr.height]);
        return { l: Math.min(p1[0], p2[0]), r: Math.max(p1[0], p2[0]),
                 t: Math.min(p1[1], p2[1]), b: Math.max(p1[1], p2[1]),
                 w: Math.abs(p2[0] - p1[0]), h: Math.abs(p2[1] - p1[1]) };
    }
    function show(tag, ly, comp, t) {
        var r = rectC(ly, comp, t);
        log("    " + tag + " top=" + r.t.toFixed(1) + " bot=" + r.b.toFixed(1) +
            " w=" + r.w.toFixed(1) + " h=" + r.h.toFixed(1));
        return r;
    }
    // set fontSize+leading on the whole layer, preserving per-run font choices
    function setSize(ly, fs, lead) {
        var v = td(ly).value;
        v.fontSize = fs;
        v.leading = lead;
        td(ly).setValue(v);
    }
    function setBoxWidth(ly, w) {
        var v = td(ly).value;
        if (!v.boxText) return false;
        v.boxTextSize = [w, v.boxTextSize[1]];
        td(ly).setValue(v);
        return true;
    }
    // shift a (possibly keyframed) Position by dyComp COMP pixels, calibrated
    function shiftY(ly, comp, t, dyComp) {
        var pos = ly.property("ADBE Transform Group").property("ADBE Position");
        var before = rectC(ly, comp, t).t;
        var probe = 100;
        if (pos.numKeys === 0) {
            var v0 = pos.value;
            pos.setValue([v0[0], v0[1] + probe, v0[2] === undefined ? 0 : v0[2]]);
        } else {
            for (var k = 1; k <= pos.numKeys; k++) {
                var kv = pos.keyValue(k);
                pos.setValueAtTime(pos.keyTime(k), [kv[0], kv[1] + probe, kv[2] === undefined ? 0 : kv[2]]);
            }
        }
        var after = rectC(ly, comp, t).t;
        var perUnit = (after - before) / probe;          // comp px per position unit
        if (Math.abs(perUnit) < 1e-6) { log("    !! calibration failed, reverting"); perUnit = 1; }
        var remainder = dyComp / perUnit - probe;        // we already moved +probe
        if (pos.numKeys === 0) {
            var v1 = pos.value;
            pos.setValue([v1[0], v1[1] + remainder, v1[2] === undefined ? 0 : v1[2]]);
        } else {
            for (var k2 = 1; k2 <= pos.numKeys; k2++) {
                var kv2 = pos.keyValue(k2);
                pos.setValueAtTime(pos.keyTime(k2), [kv2[0], kv2[1] + remainder, kv2[2] === undefined ? 0 : kv2[2]]);
            }
        }
        log("    shiftY: perUnit=" + perUnit.toFixed(4) + " wanted=" + dyComp.toFixed(1) +
            " got=" + (rectC(ly, comp, t).t - before).toFixed(1) + " comp px");
    }
    // multiply every Scale key (and the static value) by f
    function scaleBy(ly, f) {
        var sc = ly.property("ADBE Transform Group").property("ADBE Scale");
        if (sc.numKeys === 0) {
            var v = sc.value;
            sc.setValue([v[0] * f, v[1] * f]);
        } else {
            for (var k = 1; k <= sc.numKeys; k++) {
                var kv = sc.keyValue(k);
                sc.setValueAtTime(sc.keyTime(k), [kv[0] * f, kv[1] * f]);
            }
        }
    }

    var touched = {};
    try {
        var want = "ES_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) {
            try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC) {}
            app.open(new File(REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/" + want));
        }
        log("project=" + decodeURI(app.project.file.name));

        // ================= 1. API Feed_3 @f74 =================
        // "headline ... in previous version was better" -> restore authored 140/150
        var c = findComp(P + "API Feed_3"), t = 74 / 25;
        log("\n== API Feed_3 @f74: restore headline to fontSize 140 / leading 150 ==");
        show("L4 before", c.layer(4), c, t);
        show("L5 before", c.layer(5), c, t);
        setSize(c.layer(4), 140, 150);
        setSize(c.layer(5), 140, 150);
        show("L4 after ", c.layer(4), c, t);
        show("L5 after ", c.layer(5), c, t);
        touched["API Feed_3"] = 1;

        // ================= 2. Range Analyzer_4 @f101 =================
        // "MENOS REFERENCIAS should be capitalized" - L4 is caps=11012 (normal)
        // while its sibling L5 is 11014 (ALL CAPS). Match the sibling's STYLE
        // rather than rewriting the stored text: the discrepancy is the styling.
        c = findComp(P + "Range Analyzer_4"); t = 101 / 25;
        log("\n== Range Analyzer_4 @f101: L4 -> ALL CAPS (match sibling L5) ==");
        show("L4 before", c.layer(4), c, t);
        var v = td(c.layer(4)).value;
        v.fontCapsOption = FontCapsOption.FONT_ALL_CAPS;
        td(c.layer(4)).setValue(v);
        var r = show("L4 after ", c.layer(4), c, t);
        log("    box width=" + td(c.layer(4)).value.boxTextSize[0].toFixed(1) +
            " -> must exceed ink w or it wraps");
        touched["Range Analyzer_4"] = 1;

        // ================= 3. TecDoc_4 @f188 =================
        // "same font size, use the bigger one" + "remove line spacing"
        c = findComp(P + "TecDoc_4"); t = 188 / 25;
        log("\n== TecDoc_4 @f188: equalize L4 to L5's scale, then tighten pitch ==");
        var r4 = show("L4 before", c.layer(4), c, t);
        var r5 = show("L5 before", c.layer(5), c, t);
        scaleBy(c.layer(4), 106.44 / 100.0);     // L5's baseline scale
        r4 = show("L4 after scale", c.layer(4), c, t);
        // target pitch: EN runs 155 at cap ~107; at this cap that is ~97
        var pitchNow = r5.t - r4.t;
        var target = 97;
        log("    pitch now=" + pitchNow.toFixed(1) + " target=" + target);
        shiftY(c.layer(5), c, t, target - pitchNow);
        r5 = show("L5 after ", c.layer(5), c, t);
        log("    final pitch=" + (r5.t - r4.t).toFixed(1));

        // ================= 4. TecDoc_4 @f377 =================
        // "increase font size of 'Firma un contrato con...'" -> back to V1 pitch
        t = 377 / 25;
        log("\n== TecDoc_4 @f377: L9 paragraph x1.08 (V1 pitch 61 vs V2 56.8) ==");
        show("L9 before", c.layer(9), c, t);
        setSize(c.layer(9), 46.45 * 1.08, 55.74 * 1.08);
        show("L9 after ", c.layer(9), c, t);
        log("    box width=" + td(c.layer(9)).value.boxTextSize[0].toFixed(1) + " (V1 widest ink was 1101)");
        touched["TecDoc_4"] = 1;

        // ================= 5. TecDoc_5 @f128 headline =================
        // "remove line spacing between DE FORMA CONTINUA and MEDIANTE IDP.
        //  Make font size bigger."  EN is the size authority (no target given).
        c = findComp(P + "TecDoc_5"); t = 128 / 25;
        log("\n== TecDoc_5 @f128: headline to 140/150, then uniform pitch ==");
        r4 = show("L4 before", c.layer(4), c, t);
        r5 = show("L5 before", c.layer(5), c, t);
        setSize(c.layer(4), 140, 150);
        setSize(c.layer(5), 140, 150);
        r4 = show("L4 after size", c.layer(4), c, t);
        r5 = show("L5 after size", c.layer(5), c, t);
        // L4 holds 2 lines; its internal pitch is the uniform pitch we want
        var innerPitch = 150 * (c.layer(4).property("ADBE Transform Group")
                                 .property("ADBE Scale").valueAtTime(t, false)[0] / 100);
        var wantTop = r4.t + 2 * innerPitch;
        log("    inner pitch=" + innerPitch.toFixed(1) + "  want L5 top=" + wantTop.toFixed(1) +
            " (now " + r5.t.toFixed(1) + ")");
        shiftY(c.layer(5), c, t, wantTop - r5.t);
        show("L5 after ", c.layer(5), c, t);

        // ================= 6. TecDoc_5 @f128 white box =================
        // "was much better in the previous version. Change it back."
        // V1 pitch 81 comp px vs V2 60.2 -> x1.345 on fontSize AND leading.
        // V1's widest line was 1441, so the box must be wider than the 1429.4
        // the re-localize left, or it cannot reproduce V1's line breaks.
        log("\n== TecDoc_5 @f128: white box L9 x1.345 (V1 pitch 81 / V2 60.2) ==");
        show("L9 before", c.layer(9), c, t);
        setBoxWidth(c.layer(9), 1470);
        setSize(c.layer(9), 49.50 * 1.345, 59.40 * 1.345);
        show("L9 after ", c.layer(9), c, t);

        // ================= 7. TecDoc_5 @f297 white box =================
        // "was not meant to be changed. Previous version was great, change it back."
        t = 297 / 25;
        log("\n== TecDoc_5 @f297: white box L8 x1.315 (V1 pitch 79 / V2 60.1) ==");
        show("L8 before", c.layer(8), c, t);
        setBoxWidth(c.layer(8), 1470);
        setSize(c.layer(8), 49.50 * 1.315, 59.40 * 1.315);
        show("L8 after ", c.layer(8), c, t);
        touched["TecDoc_5"] = 1;

        app.project.save();
        log("\nSAVED " + decodeURI(app.project.file.fsName));
        var names = [];
        for (var kk in touched) names.push(kk);
        log("TOUCHED=" + names.join(","));
    } catch (err) {
        log("ERROR: " + err.toString() + " @line " + (err.line || "?"));
    }
    var f = new File(out); f.encoding = "UTF-8"; f.open("w"); f.write(res.join("\n")); f.close();
    var d = new File(out + ".done"); d.open("w"); d.write("1"); d.close();
})();
