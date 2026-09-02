(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var FOLDER = REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Enable pillar folder/";
    var out = REPO + "/01_work/probe_esfrnl_structural_out.txt";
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
        return { l: Math.min(p1[0], p2[0]), r: Math.max(p1[0], p2[0]), cy: (Math.min(p1[1], p2[1]) + Math.max(p1[1], p2[1])) / 2 };
    }
    function measureHeader(compName, tag) {
        var c = findComp(compName);
        if (!c) { log("  " + tag + ": comp not found"); return; }
        var t = c.duration * 0.3;
        var iconLy = null, titleLy = null;
        for (var i = 1; i <= c.numLayers; i++) {
            var ly = c.layer(i);
            if (!titleLy) {
                var td = null;
                try { td = ly.property("ADBE Text Properties").property("ADBE Text Document"); } catch (e) {}
                if (td && td.value.text.replace(/[\r\s]/g, "").length > 0) titleLy = ly;
            }
            if (!iconLy && /icon/i.test(ly.name)) iconLy = ly;
        }
        if (!iconLy) {
            for (var j = 1; j <= c.numLayers; j++) {
                var ly2 = c.layer(j);
                var td2 = null;
                try { td2 = ly2.property("ADBE Text Properties").property("ADBE Text Document"); } catch (e2) {}
                if (!td2 && ly2.enabled) { iconLy = ly2; break; }
            }
        }
        if (!iconLy || !titleLy) { log("  " + tag + ": icon/title not found"); return; }
        var cIcon = centerYcomp(iconLy, t);
        var cTitle = centerYcomp(titleLy, t);
        if (!cIcon || !cTitle) { log("  " + tag + ": measurement failed"); return; }
        log("  " + tag + ": dy=" + (cIcon.cy - cTitle.cy).toFixed(1));
    }
    function measureTS3(lang) {
        var ts3 = findComp(lang + "_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Technical Services_3");
        if (!ts3) { log("  TS3: comp not found"); return; }
        var t3 = ts3.duration * 0.6;
        var l12 = ts3.layer(12), l13 = ts3.layer(13);
        var l9icon = ts3.layer(9), l11icon = ts3.layer(11);
        var c12 = centerYcomp(l12, t3), c9 = centerYcomp(l9icon, t3);
        var c13 = centerYcomp(l13, t3), c11 = centerYcomp(l11icon, t3);
        if (!c12 || !c9 || !c13 || !c11) { log("  TS3: measurement failed"); return; }
        var overlap12 = c9.r - c12.l;
        var overlap13left = c11.r - c13.l;
        var overlap13right = c13.r - c9.l;
        log("  TS3 L12 vs icon: overlap=" + overlap12.toFixed(1));
        log("  TS3 L13 vs left icon: overlap=" + overlap13left.toFixed(1) + " vs right icon: overlap=" + overlap13right.toFixed(1));
    }
    try {
        var LANGS = ["ES", "FR", "NL"];
        for (var li = 0; li < LANGS.length; li++) {
            var LANG = LANGS[li];
            var want = LANG + "_WL_AMF_2026_360 Tree_Enable pillar.aep";
            app.open(new File(FOLDER + want));
            log("=== " + LANG + " ===");
            measureHeader("HEADER_Co-Visits_Light_EN", "CoVisits Light");
            measureHeader("HEADER_Technical Services_Light_EN", "TechServices Light (control)");
            measureHeader("HEADER_PTA_Light_EN", "PTA Light (control)");
            measureTS3(LANG);
        }
    } catch (eAll) { log("ERROR " + eAll.toString() + " line " + eAll.line); }
    try {
        var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w");
        fo.write(res.join("\n")); fo.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
