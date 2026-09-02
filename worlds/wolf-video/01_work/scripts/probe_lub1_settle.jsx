// probe_lub1_settle.jsx - sample Lubriscan Oil Analysis_1 icon-label centering
// across many timestamps to separate a real position bug from mid-animation
// sampling (these labels reveal on a staggered slide-in).
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var out = REPO + "/01_work/probe_lub1_settle_out.txt";
    var res = [];
    function log(s) { res.push(s); }
    function centerYcomp(ly, t) {
        var r;
        try { r = ly.sourceRectAtTime(t, false); } catch (e) { return null; }
        if (!r) return null;
        var p1, p2;
        try {
            p1 = ly.sourcePointToComp([r.left, r.top]);
            p2 = ly.sourcePointToComp([r.left + r.width, r.top + r.height]);
        } catch (e2) { return null; }
        return { cy: (p1[1] + p2[1]) / 2 };
    }
    function findComp(name) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === name) return it;
        }
        return null;
    }
    try {
        var comp = findComp("DE_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Lubriscan Oil Analysis_1");
        log("project=" + decodeURI(app.project.file.name));
        log("comp duration=" + comp.duration.toFixed(2));
        var pairs = [
            { label: "Earthmoving(L25)/icon(L26,L27)", text: 25, icons: [26, 27] },
            { label: "Construction(L29)/icon(L30,L31)", text: 29, icons: [30, 31] },
            { label: "Transport(L33)/icon(L34,L35)", text: 33, icons: [34, 35] },
            { label: "Mining(L21)/icon(L22,L23)", text: 21, icons: [22, 23] },
            { label: "Forestry(L13)/icon(L14,L16)", text: 13, icons: [14, 16] },
            { label: "Agriculture(L17)/icon(L18,L19)", text: 17, icons: [18, 19] }
        ];
        var fractions = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];
        for (var p = 0; p < pairs.length; p++) {
            var pr = pairs[p];
            log("\n-- " + pr.label + " --");
            var textLy = comp.layer(pr.text);
            var iconLys = [];
            for (var q = 0; q < pr.icons.length; q++) iconLys.push(comp.layer(pr.icons[q]));
            for (var fi = 0; fi < fractions.length; fi++) {
                var t = comp.duration * fractions[fi];
                var ct = centerYcomp(textLy, t);
                var icSum = 0, icN = 0;
                for (var qi = 0; qi < iconLys.length; qi++) {
                    var ci = centerYcomp(iconLys[qi], t);
                    if (ci) { icSum += ci.cy; icN++; }
                }
                if (ct && icN > 0) {
                    var icAvg = icSum / icN;
                    var dy = ct.cy - icAvg;
                    log("  t=" + t.toFixed(2) + "  textCY=" + ct.cy.toFixed(1) + "  iconCY=" + icAvg.toFixed(1) +
                        "  dy=" + dy.toFixed(1));
                }
            }
        }
    } catch (eAll) { log("ERROR " + eAll.toString() + " line " + eAll.line); }
    try {
        var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w");
        fo.write(res.join("\n")); fo.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
