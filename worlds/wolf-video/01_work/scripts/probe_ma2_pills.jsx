// Probe MA_2 pills L10 (words 5-9) and L25 (words 22-24): size key times/values + word windows.
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/probe_ma2_pills_out.txt";
    var res = [];
    try {
        var comp = null;
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (!(it instanceof CompItem)) continue;
            if (it.name.indexOf("Market Analyzer_2") >= 0 && it.name.indexOf("CAT+DATA") >= 0) { comp = it; break; }
        }
        if (!comp) { res.push("no comp"); }
        else {
            res.push("COMP " + comp.name);
            var pills = [{ pill: 10, words: [5, 6, 7, 8, 9] }, { pill: 25, words: [22, 23, 24] }];
            for (var p = 0; p < pills.length; p++) {
                var ly = comp.layer(pills[p].pill);
                res.push("PILL L" + pills[p].pill + " '" + ly.name + "'");
                function findRectSize(grp) {
                    for (var q = 1; q <= grp.numProperties; q++) {
                        var pr = grp.property(q);
                        if (pr.matchName === "ADBE Vector Shape - Rect") return pr.property("ADBE Vector Rect Size");
                        if (pr.propertyType === PropertyType.INDEXED_GROUP || pr.propertyType === PropertyType.NAMED_GROUP) {
                            var r = findRectSize(pr);
                            if (r) return r;
                        }
                    }
                    return null;
                }
                var szP = findRectSize(ly.property("ADBE Root Vectors Group"));
                res.push(" keys=" + szP.numKeys);
                for (var k = 1; k <= szP.numKeys; k++)
                    res.push(" key" + k + " t=" + szP.keyTime(k).toFixed(3) + " v=" + Math.round(szP.keyValue(k)[0]) + "x" + Math.round(szP.keyValue(k)[1]));
                for (var w = 0; w < pills[p].words.length; w++) {
                    var L = pills[p].words[w];
                    var tl = comp.layer(L);
                    var txt = ""; try { txt = tl.property("Source Text").value.text.substr(0, 25); } catch (e) {}
                    res.push(" L" + L + " in=" + tl.inPoint.toFixed(3) + " out=" + tl.outPoint.toFixed(3) + " '" + txt + "'");
                }
            }
        }
    } catch (eAll) { res.push("ERROR " + eAll.toString()); }
    try {
        var f = new File(out); f.encoding = "UTF-8"; f.open("w");
        f.write(res.join("\n")); f.close();
        var d = new File(out + ".done"); d.open("w"); d.write("done"); d.close();
    } catch (eW) {}
})();
