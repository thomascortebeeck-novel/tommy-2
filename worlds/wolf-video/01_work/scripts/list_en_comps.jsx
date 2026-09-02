(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var out = REPO + "/01_work/list_en_comps_out.txt";
    var res = [];
    try {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name.indexOf("Technical Services") >= 0) res.push(it.name);
        }
    } catch (e) { res.push("ERROR " + e.toString()); }
    var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w");
    fo.write(res.join("\n")); fo.close();
    var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
})();
