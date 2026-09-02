(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var FOLDER = REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Enable pillar folder/";
    var out = REPO + "/01_work/probe_ts2_l4_runs_out.txt";
    var res = [];
    function log(s) { res.push(s); }
    function findComp(name) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === name) return it;
        }
        return null;
    }
    function dumpRuns(ly, tag) {
        var td = ly.property("ADBE Text Properties").property("ADBE Text Document");
        var v = td.value;
        log(tag + " text=\"" + v.text.replace(/\r/g,"\r") + "\"");
        var n = v.text.length;
        var i = 0;
        while (i < n) {
            var cr = v.characterRange(i, i+1);
            var j = i+1;
            while (j < n) {
                var cr2 = v.characterRange(j, j+1);
                if (cr2.fontSize !== cr.fontSize || cr2.font !== cr.font) break;
                j++;
            }
            log("  [" + i + "," + j + ") font=" + cr.font + " size=" + cr.fontSize + " text=\"" + v.text.substring(i,j).replace(/\r/g,"\r") + "\"");
            i = j;
        }
    }
    try {
        // EN master
        var enWant = "WL_AMF_2026_360 Tree_Enable pillar.aep";
        app.open(new File(FOLDER + enWant));
        log("project=" + decodeURI(app.project.file.name));
        var ts2en = findComp("WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Technical Services_2");
        if (ts2en) dumpRuns(ts2en.layer(4), "EN TS2 L4");
        else {
            log("EN TS2 comp not found - dumping all comp names, numItems=" + app.project.numItems);
            for (var ii = 1; ii <= app.project.numItems; ii++) {
                var itx = app.project.item(ii);
                if (itx instanceof CompItem) log("  comp: \"" + itx.name + "\"");
            }
        }
    } catch (eAll) { log("ERROR " + eAll.toString() + " line " + eAll.line); }
    try {
        var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w");
        fo.write(res.join("\n")); fo.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
