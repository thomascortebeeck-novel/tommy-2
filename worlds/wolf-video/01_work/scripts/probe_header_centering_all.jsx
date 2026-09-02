(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var FOLDER = REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Enable pillar folder/";
    var out = REPO + "/01_work/probe_header_centering_all_out.txt";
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
        return (Math.min(p1[1], p2[1]) + Math.max(p1[1], p2[1])) / 2;
    }
    function measureHeader(compName, tag) {
        var c = findComp(compName);
        if (!c) { log(tag + ": comp not found (" + compName + ")"); return; }
        var t = c.duration * 0.3;
        // find the icon layer (first shape/footage layer near top-left) and the title layer
        // heuristic: icon = layer whose name contains "icon" or is layer 1 shape; title = first layer with non-empty text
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
            // fallback: first non-text visible layer
            for (var j = 1; j <= c.numLayers; j++) {
                var ly2 = c.layer(j);
                var td2 = null;
                try { td2 = ly2.property("ADBE Text Properties").property("ADBE Text Document"); } catch (e2) {}
                if (!td2 && ly2.enabled) { iconLy = ly2; break; }
            }
        }
        if (!iconLy || !titleLy) { log(tag + ": icon or title layer not found (icon=" + (iconLy?iconLy.name:"null") + " title=" + (titleLy?titleLy.name:"null") + ")"); return; }
        var cIcon = centerYcomp(iconLy, t);
        var cTitle = centerYcomp(titleLy, t);
        if (cIcon === null || cTitle === null) { log(tag + ": measurement failed"); return; }
        var dy = cIcon - cTitle;
        log(tag + ": icon=\"" + iconLy.name + "\" title=\"" + titleLy.name + "\" iconY=" + cIcon.toFixed(1) + " titleY=" + cTitle.toFixed(1) + " dy=" + dy.toFixed(1));
    }
    try {
        var LANG = "IT";
        var want = LANG + "_WL_AMF_2026_360 Tree_Enable pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) app.open(new File(FOLDER + want));
        log("project=" + decodeURI(app.project.file.name));
        measureHeader("HEADER_Co-Visits_Light_EN", "CoVisits Light");
        measureHeader("HEADER_Co-Visits_Dark_EN", "CoVisits Dark");
        measureHeader("HEADER_Lubriscan Oil Analysis_Light_EN", "Lubriscan Light");
        measureHeader("HEADER_Technical Services_Light_EN", "TechServices Light");
        measureHeader("HEADER_P&O Training_Light_EN", "P&O Light");
        measureHeader("HEADER_PTA_Light_EN", "PTA Light");
    } catch (eAll) { log("ERROR " + eAll.toString() + " line " + eAll.line); }
    try {
        var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w");
        fo.write(res.join("\n")); fo.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
