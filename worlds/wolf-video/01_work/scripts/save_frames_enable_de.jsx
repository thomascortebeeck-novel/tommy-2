// save_frames_enable_de.jsx - dump current-state PNGs for DE ENABLE round-1 QC.
// Assumes the DE ENABLE aep is already open (or opens it if not).
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var out = REPO + "/01_work/saveframes_de_enable_out.txt";
    var dstDir = REPO + "/01_work/qc/DE_ENABLE_r1";
    var res = [];
    function log(s) { res.push(s); }
    function findComp(name) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === name) return it;
        }
        return null;
    }
    try {
        var want = "DE_WL_AMF_2026_360 Tree_Enable pillar.aep";
        var FOLDER = REPO + "/00_source/aep_sources/" +
            "EN_WL_AMF_2026_360 Tree_Enable pillar Package/";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) {
            app.open(new File(FOLDER + want));
        }
        var d = new Folder(dstDir);
        if (!d.exists) d.create();

        var wanted = {
            "DE_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Co-Visits_1": [21],
            "DE_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Lubriscan Oil Analysis_1": [173],
            "DE_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Technical Services_3": [66],
            "DE_WL_AMF26_360Tree_HOME-ENABLE-TRAINING_P&O Training_4": [52],
            "DE_WL_AMF26_360Tree_HOME-ENABLE-TRAINING_PTA_2": [174]
        };

        var n = 0, miss = 0;
        for (var compName in wanted) {
            if (!wanted.hasOwnProperty(compName)) continue;
            var c = findComp(compName);
            if (!c) { log("MISSING COMP " + compName); miss++; continue; }
            var frames = wanted[compName];
            for (var i = 0; i < frames.length; i++) {
                var fr = frames[i];
                var png = new File(dstDir + "/" + compName.replace(/[^A-Za-z0-9_]/g, "_") +
                    "_f" + fr + ".png");
                try {
                    c.saveFrameToPng(fr / c.frameRate, png);
                    n++;
                } catch (eS) { log("FAIL " + compName + " f" + fr + ": " + eS.toString()); }
            }
        }
        log("SAVED " + n + " frame(s), " + miss + " comp(s) missing -> " + dstDir);
    } catch (eAll) { log("ERROR " + eAll.toString() + " line " + eAll.line); }
    try {
        var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w");
        fo.write(res.join("\n")); fo.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
