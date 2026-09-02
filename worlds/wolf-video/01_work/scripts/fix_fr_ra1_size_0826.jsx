// FR RA_1 pass 4 - the size, measured from INK, not from sourceRect.
//
// Passes 1-3 calibrated fontSize against sourceRect WIDTH and got 1275 px,
// exactly matching the delivered widest line - but these are BOX text layers,
// so sourceRect reports the BOX, not the ink. The text was wrapping inside it
// ("CORRESPOND AU / PARC") and both layers overlapped on the render. The
// documented trap, walked into anyway: rendered width cannot reveal a wrap.
//
// Ground truth comes from ink measured on the two frames:
//   delivered "VÉRIFIEZ" cap h=86, ink w=492
//   render at fontSize 154.5:      cap h=115, ink w=654
//   ratio 0.748 / 0.752  ->  fontSize = 154.5 * 0.75 = 116
// Leading STAYS at 125 source px: pass 3 already produced a measured pitch of
// 133-135 comp px against the delivered 134, and leading is independent of size.
// Layers are matte-revealed => never moved here; vertical offset is reported
// for the frame check to judge.
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/fix_fr_ra1_size_out.txt";
    var res = [];
    function log(s) { res.push(s); }
    function findComp(sub) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name.indexOf(sub) >= 0) return it;
        }
        return null;
    }
    function stOf(ly) { try { return ly.property("ADBE Text Properties").property("ADBE Text Document"); } catch (e) { return null; } }
    try {
        var AEP = "C:/Users/ThomasCortebeeck/wolf-video/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/FR_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var needOpen = true;
        try { if (app.project && app.project.file && app.project.file.fsName.indexOf("FR_WL_AMF") >= 0) needOpen = false; } catch (e0) {}
        if (needOpen) app.open(new File(AEP));
        var comp = findComp("CAT+DATA_Range Analyzer_1");
        if (!comp) throw new Error("RA_1 comp not found after open");
        var T = 19.0;
        comp.time = T;
        var SIZE = 116;
        var ls = [6, 5];
        for (var i = 0; i < ls.length; i++) {
            var li = ls[i];
            var ly = comp.layer(li), st = stOf(ly);
            var d = st.value;
            var box = "n/a";
            try { if (d.boxText) box = d.boxTextSize.toString(); } catch (eB) {}
            var cr = d.characterRange(0, d.text.length);
            cr.fontSize = SIZE;
            cr.autoLeading = false;
            cr.leading = 125;
            st.setValue(d);
            var r = ly.sourceRectAtTime(T, false);
            var tl = ly.sourcePointToComp([r.left, r.top]);
            var br = ly.sourcePointToComp([r.left + r.width, r.top + r.height]);
            // lines implied by the block height at a known pitch (125 src = 134.5 comp)
            var nLines = Math.round((br[1] - tl[1] - 95) / 134.5) + 1;
            log("L" + li + " boxText=" + box + " sz=" + SIZE + " lead=125" +
                " | compRect x " + tl[0].toFixed(0) + "-" + br[0].toFixed(0) +
                " y " + tl[1].toFixed(0) + "-" + br[1].toFixed(0) +
                " h=" + (br[1] - tl[1]).toFixed(0) + " ~lines=" + nLines +
                " | " + d.text.replace(/[\r\x03]/g, "/"));
        }
        log("DELIVERED ink: L6 4 lines y 878-1369 (w 492/961/1275/826) | L5 2 lines y 1423-1648 (w 1234/353)");
        app.project.save();
        log("SAVED");
    } catch (eAll) { log("ERROR " + eAll.toString()); }
    try {
        var f = new File(out); f.encoding = "UTF-8"; f.open("w"); f.write(res.join("\n")); f.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
