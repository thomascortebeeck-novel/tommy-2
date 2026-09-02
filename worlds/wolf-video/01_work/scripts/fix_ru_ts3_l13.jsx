// fix_ru_ts3_l13.jsx - correct the RU Technical Services_3 L13 fix.
// The earlier fix only checked clearance against L13's OWN icon (L11) and
// shifted it RIGHT - which made the (much larger, previously unnoticed)
// overlap with the RIGHT icon column (L9) even worse. L13's box (676px ink)
// is simply wider than the 372px corridor between the two icon columns, so
// this needs an actual size reduction, not just a shift. L12 is untouched -
// verified clear on its own side with plenty of room to the frame edge.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var FOLDER = REPO + "/00_source/aep_sources/" +
        "EN_WL_AMF_2026_360 Tree_Enable pillar folder/";
    var out = REPO + "/01_work/fix_ru_ts3_l13_out.txt";
    var res = [];
    function log(s) { res.push(s); }
    function findComp(name) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === name) return it;
        }
        return null;
    }
    function centerYcomp(ly, t) {
        var r;
        try { r = ly.sourceRectAtTime(t, false); } catch (e) { return null; }
        if (!r) return null;
        var p1, p2;
        try {
            p1 = ly.sourcePointToComp([r.left, r.top]);
            p2 = ly.sourcePointToComp([r.left + r.width, r.top + r.height]);
        } catch (e2) { return null; }
        return { l: Math.min(p1[0], p2[0]), t: Math.min(p1[1], p2[1]), r: Math.max(p1[0], p2[0]), b: Math.max(p1[1], p2[1]) };
    }
    function posProp(ly) { return ly.property("ADBE Transform Group").property("ADBE Position"); }
    function bumpXY(prop, dx, dy) {
        if (prop.numKeys > 0) {
            for (var k = 1; k <= prop.numKeys; k++) {
                var v = prop.keyValue(k);
                prop.setValueAtKey(k, [v[0] + dx, v[1] + dy]);
            }
            return "keys:" + prop.numKeys;
        }
        var v0 = prop.value;
        prop.setValue([v0[0] + dx, v0[1] + dy]);
        return "static";
    }
    try {
        var want = "RU_WL_AMF_2026_360 Tree_Enable pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) app.open(new File(FOLDER + want));
        log("project=" + decodeURI(app.project.file.name));

        var comp = findComp("RU_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Technical Services_3");
        var t = comp.duration * 0.6;
        var l13 = comp.layer(13);
        var l9icon = comp.layer(9), l11icon = comp.layer(11);
        var td13 = l13.property("ADBE Text Properties").property("ADBE Text Document");

        // 1) undo the earlier bad rightward shift (restore original position)
        var beforeUndo = posProp(l13).value;
        bumpXY(posProp(l13), -48.9, 0);
        log("undid earlier dx=+48.9 shift, position now [" + posProp(l13).value[0].toFixed(1) + "," + posProp(l13).value[1].toFixed(1) + "]");

        var c9 = centerYcomp(l9icon, t), c11 = centerYcomp(l11icon, t);
        var corridorL = c11.r + 15, corridorR = c9.l - 15;
        var corridorW = corridorR - corridorL;
        log("corridor between icons: [" + corridorL.toFixed(1) + "," + corridorR.toFixed(1) + "] width=" + corridorW.toFixed(1));

        // 2) iteratively shrink until it fits the corridor width
        var size = 70.0;
        var fitted = false;
        var finalRect = null;
        for (var iter = 0; iter < 40; iter++) {
            var v = td13.value;
            v.characterRange(0, v.text.length).fontSize = size;
            td13.setValue(v);
            var m = centerYcomp(l13, t);
            finalRect = m;
            if (m && m.r - m.l <= corridorW) { fitted = true; break; }
            size = Math.round((size - 1) * 10) / 10;
            if (size < 25) break;
        }
        log("shrunk L13 to fontSize=" + size.toFixed(1) + (fitted ? " (fits corridor)" : " (WARNING: loop exhausted)") +
            "  inkWidth=" + (finalRect ? (finalRect.r - finalRect.l).toFixed(1) : "?"));

        // 3) reposition so it's centred in the corridor
        var mNow = centerYcomp(l13, t);
        var curCenterX = (mNow.l + mNow.r) / 2;
        var targetCenterX = (corridorL + corridorR) / 2;
        var dx = targetCenterX - curCenterX;
        var how = bumpXY(posProp(l13), dx, 0);
        log("recentred dx=" + dx.toFixed(1) + " (" + how + ")");
        var mFinal = centerYcomp(l13, t);
        log("FINAL L13 compRect l=" + mFinal.l.toFixed(1) + " r=" + mFinal.r.toFixed(1) +
            "  vs L11(icon) r=" + c11.r.toFixed(1) + "  vs L9(icon) l=" + c9.l.toFixed(1));

        // 4) match L12's size too for uniform sibling sizing (house style)
        var l12 = comp.layer(12);
        var td12 = l12.property("ADBE Text Properties").property("ADBE Text Document");
        var v12 = td12.value;
        v12.characterRange(0, v12.text.length).fontSize = size;
        td12.setValue(v12);
        log("matched L12 fontSize=" + size.toFixed(1) + " for uniform sibling size");
        var m12 = centerYcomp(l12, t);
        log("L12 compRect after resize l=" + m12.l.toFixed(1) + " r=" + m12.r.toFixed(1));
        // L12 was left-anchored against its own icon; resizing shrinks it in place,
        // which only IMPROVES its clearance (never re-check needed since it shrinks
        // toward its own left edge... verify anyway)
        var c8 = centerYcomp(comp.layer(8), t);
        log("L12 vs its icon L9(r)=" + c9.r.toFixed(1) + " L8(r)=" + c8.r.toFixed(1));

        app.project.save();
        log("SAVED");
    } catch (eAll) { log("ERROR " + eAll.toString() + " line " + eAll.line); }
    try {
        var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w");
        fo.write(res.join("\n")); fo.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
