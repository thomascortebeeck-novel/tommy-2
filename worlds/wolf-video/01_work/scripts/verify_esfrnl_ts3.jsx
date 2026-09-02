(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var FOLDER = REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Enable pillar folder/";
    var out = REPO + "/01_work/verify_esfrnl_ts3_out.txt";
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
        return { l: Math.min(p1[0], p2[0]), r: Math.max(p1[0], p2[0]) };
    }
    function checkLang(LANG) {
        var want = LANG + "_WL_AMF_2026_360 Tree_Enable pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) app.open(new File(FOLDER + want));
        var ts3 = findComp(LANG + "_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Technical Services_3");
        if (!ts3) { log(LANG + ": TS3 not found"); return; }
        var t3 = ts3.duration * 0.6;
        var l12 = ts3.layer(12), l13 = ts3.layer(13);
        var l9icon = ts3.layer(9), l11icon = ts3.layer(11);
        var c12 = centerYcomp(l12, t3), c9 = centerYcomp(l9icon, t3);
        var c13 = centerYcomp(l13, t3), c11 = centerYcomp(l11icon, t3);
        log(LANG + ": L12 overlap=" + (c9.r - c12.l).toFixed(1) + "  L13 left=" + (c11.r - c13.l).toFixed(1) + " right=" + (c13.r - c9.l).toFixed(1));
    }
    try {
        checkLang("ES");
        checkLang("FR");
        checkLang("NL");
    } catch (eAll) { log("ERROR " + eAll.toString() + " line " + eAll.line); }
    try {
        var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w");
        fo.write(res.join("\n")); fo.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
