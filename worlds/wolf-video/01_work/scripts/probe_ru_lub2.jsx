// probe_ru_lub2.jsx - is Lubriscan Oil Analysis_2's L6/L7 (and L8/L9 icons)
// overlap real (simultaneously visible) or a sequential-reveal artifact?
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var out = REPO + "/01_work/probe_ru_lub2_out.txt";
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
        var comp = findComp("RU_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Lubriscan Oil Analysis_2");
        log("duration=" + comp.duration.toFixed(2));
        var layers = [6, 7, 8, 9];
        for (var fr = 0; fr <= 1.0; fr += 0.05) {
            var t = comp.duration * fr;
            var parts = [];
            for (var li = 0; li < layers.length; li++) {
                var ly = comp.layer(layers[li]);
                var op = ly.property("ADBE Transform Group").property("ADBE Opacity").valueAtTime(t, false);
                parts.push("L" + layers[li] + "=" + op.toFixed(0));
            }
            log("t=" + t.toFixed(2) + "  " + parts.join(" "));
        }
    } catch (eAll) { log("ERROR " + eAll.toString() + " line " + eAll.line); }
    try {
        var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w");
        fo.write(res.join("\n")); fo.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
