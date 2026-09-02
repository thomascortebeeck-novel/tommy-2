// save_frames.jsx - pull the exact frames a reviewer drew on straight out of
// the project, without aerender.
//
// A drawn comment is unactionable until you can SEE the frame it was drawn on.
// Rendering a whole 4K comp to inspect one frame costs ~6-10 min here; AE's own
// CompItem.saveFrameToPng writes that single frame in seconds, from the CURRENT
// state of the aep - which is exactly what we need to judge whether a note is
// still outstanding after the 08-24 re-localize.
//
// Reads  01_work/{lang}_frames_wanted.json   {comp: [frame, ...]}
// Writes 01_work/qc/{LANG}_frames/{comp}_f{frame}.png
//
// NB the project is closed WITHOUT saving before opening the next one. The
// mid-word scans added and removed temp text layers, which leaves the project
// dirty; something then wrote NL and IT back to disk with no save call in the
// script. Closing explicitly removes that whole class of surprise.
(function () {
    var LANG = "%%LANG%%";
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var out = REPO + "/01_work/saveframes_" + LANG.toLowerCase() + "_out.txt";
    var src = REPO + "/01_work/" + LANG.toLowerCase() + "_frames_wanted.json";
    var dstDir = REPO + "/01_work/qc/" + LANG + "_frames";
    var res = [];
    function log(s) { res.push(s); }
    function findComp(sub) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name.indexOf(sub) >= 0) return it;
        }
        return null;
    }
    try {
        var want = LANG + "_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) {
            try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC) {}
            app.open(new File(REPO + "/00_source/aep_sources/" +
                "EN_WL_AMF_2026_360 Tree_Connect pillar Package/" + want));
        }
        var d = new Folder(dstDir);
        if (!d.exists) d.create();

        var f = new File(src); f.open("r"); var raw = f.read(); f.close();
        var wanted = eval("(" + raw + ")");   // ExtendScript has no JSON.parse

        var n = 0, miss = 0;
        for (var compName in wanted) {
            if (!wanted.hasOwnProperty(compName)) continue;
            var c = findComp("CAT+DATA_" + compName);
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
