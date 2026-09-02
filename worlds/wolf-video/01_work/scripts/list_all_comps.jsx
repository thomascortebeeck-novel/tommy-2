(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/list_all_comps_out.txt";
    var res = [];
    for (var i = 1; i <= app.project.numItems; i++) {
        var it = app.project.item(i);
        if (it instanceof CompItem && (it.name.indexOf("PTA")>=0 || it.name.indexOf("P&O")>=0)) res.push(it.name);
    }
    var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w");
    fo.write(res.join("\n")); fo.close();
    var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
})();
