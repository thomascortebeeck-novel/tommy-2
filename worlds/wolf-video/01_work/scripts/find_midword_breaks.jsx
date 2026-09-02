// find_midword_breaks.jsx - words that CANNOT fit their own box.
//
// DE API Feed_1 renders "Fahrzeugkompatibilitätsdate / n": After Effects wrapped
// inside the word. The project text is one unbroken string, so nothing in the
// text dump can reveal it - it only exists once AE lays the text out.
//
// The test is decidable without rendering: measure each WORD's ink width at the
// layer's own font and size, and compare it with the layer's box width. A word
// wider than the box has nowhere to go and MUST break mid-word. That is a
// sufficient condition, not a heuristic - no false positives, though a word
// that merely *nearly* fills the box can still break for other reasons, so this
// is a floor on the problem rather than a complete list.
//
// German and Dutch compounds are the whole risk here
// (Fahrzeugkompatibilitätsdaten, Konversionsverluste), which is why this sweeps
// every language rather than the one comp that was noticed.
//
// Ink is measured on a throwaway POINT-text layer: sourceRectAtTime on BOX text
// reports the BOX, not the ink, so it can neither size text nor reveal a wrap.
(function () {
    var LANG = "%%LANG%%";
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var out = REPO + "/01_work/midword_" + LANG.toLowerCase() + "_out.txt";
    var res = [];
    function log(s) { res.push(s); }
    function findComps() {
        var a = [];
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name.indexOf("CAT+DATA_") >= 0) a.push(it);
        }
        return a;
    }
    function doc(ly) {
        try { return ly.property("ADBE Text Properties").property("ADBE Text Document"); }
        catch (e) { return null; }
    }
    function inkWidth(comp, str, font, size) {
        var tmp = comp.layers.addText(str);
        try {
            var td = doc(tmp), v = td.value;
            v.font = font; v.fontSize = size; v.text = str;
            td.setValue(v);
            return tmp.sourceRectAtTime(0, false).width;
        } catch (e) { return -1; }
        finally { try { tmp.remove(); } catch (e2) {} }
    }
    try {
        var want = LANG + "_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) {
            app.open(new File(REPO + "/00_source/aep_sources/" +
                "EN_WL_AMF_2026_360 Tree_Connect pillar Package/" + want));
        }
        var comps = findComps();
        log(LANG + ": scanning " + comps.length + " comps");
        var nLayer = 0, nHit = 0;

        for (var ci = 0; ci < comps.length; ci++) {
            var c = comps[ci];
            for (var li = 1; li <= c.numLayers; li++) {
                var ly = c.layer(li);
                if (!ly.enabled) continue;
                var td = doc(ly);
                if (!td) continue;
                var v;
                try { v = td.value; } catch (e) { continue; }
                if (!v.boxText) continue;          // point text cannot wrap
                var txt = String(v.text || "");
                if (!txt) continue;
                nLayer++;
                var boxW = v.boxTextSize[0];
                // AE reserves a little inset inside the box before wrapping
                var usable = boxW - 4;
                var words = txt.split(/[\s\r\n\x03]+/);
                var seen = {};
                for (var wi = 0; wi < words.length; wi++) {
                    var w = words[wi];
                    // only long words can plausibly overflow; skip the noise
                    if (w.length < 12 || seen[w]) continue;
                    seen[w] = true;
                    var iw = inkWidth(c, w, v.font, v.fontSize);
                    if (iw > usable) {
                        nHit++;
                        // print the USABLE width, not the raw box: the earlier
                        // line read "ink 985 > box 986", which looks like the
                        // check fired on a word that fits.
                        log("MIDWORD " + c.name.replace(/^.*CAT\+DATA_/, "") +
                            " L" + li + "  '" + w + "'  ink " + iw.toFixed(0) +
                            " > usable " + usable.toFixed(0) +
                            " (box " + boxW.toFixed(0) + ", over by " +
                            (iw - usable).toFixed(0) + "px)" +
                            "  (" + v.fontSize.toFixed(1) + "pt " + v.font + ")");
                    }
                }
            }
        }
        log("SCANNED " + nLayer + " box-text layers, " + nHit + " word(s) wider than their box");
    } catch (eAll) { log("ERROR " + eAll.toString() + " line " + eAll.line); }
    try {
        var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w");
        fo.write(res.join("\n")); fo.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
