// FR polish pass 2026-08-26: curly apostrophes on remaining commented-comp
// layers + TD_5 subtitle re-break (3 ragged lines -> delivered 2 lines).
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/fix_fr_polish_0826_out.txt";
    var res = [];
    var AEP = "C:/Users/ThomasCortebeeck/wolf-video/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/FR_WL_AMF_2026_360 Tree_Connect pillar.aep";
    function log(s) { res.push(s); }
    function findComp(sub) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name.indexOf(sub) >= 0) return it;
        }
        return null;
    }
    function stOf(ly) { try { return ly.property("ADBE Text Properties").property("ADBE Text Document"); } catch (e) { return null; } }
    function capStyles(td) {
        var n = td.text.length, arr = [];
        for (var i = 0; i < n; i++) {
            var cr = td.characterRange(i, i + 1);
            var f = null, s = null, c = null;
            try { f = cr.fontObject; } catch (e1) {}
            try { s = cr.fontSize; } catch (e2) {}
            try { c = cr.fillColor; } catch (e3) {}
            arr.push([f, s, c]);
        }
        return arr;
    }
    function putStyles(td, arr) {
        var n = Math.min(td.text.length, arr.length);
        for (var i = 0; i < n; i++) {
            var cr = td.characterRange(i, i + 1);
            try { if (arr[i][0]) cr.fontObject = arr[i][0]; } catch (e1) {}
            try { if (arr[i][1]) cr.fontSize = arr[i][1]; } catch (e2) {}
            try { if (arr[i][2]) cr.fillColor = arr[i][2]; } catch (e3) {}
        }
    }
    function swapStatic(st, newText, tag) {
        var td = st.value;
        if (td.text.length !== newText.length) { log(tag + " LEN-MISMATCH"); return; }
        var styles = capStyles(td);
        td.text = newText; st.setValue(td);
        td = st.value; putStyles(td, styles); st.setValue(td);
        log(tag + " ok");
    }
    function curlyLayer(comp, needle, tag) {
        if (!comp) { log(tag + " comp missing"); return; }
        var hits = 0;
        for (var L = 1; L <= comp.numLayers; L++) {
            var st = stOf(comp.layer(L));
            if (!st) continue;
            var nk = 0; try { nk = st.numKeys; } catch (eK) {}
            if (nk > 0) {
                for (var k = 1; k <= nk; k++) {
                    var ktd = st.keyValue(k);
                    if (ktd.text.indexOf(needle) >= 0 && ktd.text.indexOf("'") >= 0) {
                        var styles = capStyles(ktd);
                        ktd.text = ktd.text.replace(/'/g, "\u2019");
                        st.setValueAtKey(k, ktd);
                        ktd = st.keyValue(k);
                        putStyles(ktd, styles);
                        st.setValueAtKey(k, ktd);
                        hits++; log(tag + " L" + L + " K" + k + " curly");
                    }
                }
            } else {
                var t = st.value.text;
                if (t.indexOf(needle) >= 0 && t.indexOf("'") >= 0) {
                    swapStatic(st, t.replace(/'/g, "\u2019"), tag + " L" + L + " curly");
                    hits++;
                }
            }
        }
        if (!hits) log(tag + " no hit");
    }
    try {
        var needOpen = true;
        try { if (app.project && app.project.file && app.project.file.fsName.indexOf("FR_WL_AMF") >= 0) needOpen = false; } catch (e0) {}
        if (needOpen) app.open(new File(AEP));

        // TD_5 L11 curly + L12 re-break
        var td5 = findComp("CAT+DATA_TecDoc_5");
        curlyLayer(td5, "emploi", "TD5-emploi");
        try {
            var st12 = stOf(td5.layer(12));
            var t = st12.value.text;
            var flat = t.replace(/[\r\x03]/g, " ");
            var pi = flat.indexOf(" VOTRE SYST");
            if (pi > 0) {
                var target = flat.substring(0, pi) + "\r" + flat.substring(pi + 1);
                swapStatic(st12, target, "TD5 L12 rebreak");
            } else log("TD5 L12 pattern not found: " + flat.substring(0, 50));
        } catch (eA) { log("TD5 L12 ERR " + eA); }

        // MA_4 L15: 4th line is a stranded "segment." - shrink until 3 lines
        try {
            var ma4 = findComp("CAT+DATA_Market Analyzer_4");
            var st15 = stOf(ma4.layer(15));
            function linesOf15() {
                var d = st15.value;
                var lead = d.leading;
                if (!lead || lead <= 0 || d.autoLeading) lead = d.fontSize * 1.2;
                var r = ma4.layer(15).sourceRectAtTime(4.0, false);
                return Math.round(r.height / lead);
            }
            var g = 0;
            while (linesOf15() > 3 && g < 10) {
                var d15 = st15.value;
                var cr15 = d15.characterRange(0, d15.text.length);
                cr15.fontSize = d15.fontSize - 1.5;
                st15.setValue(d15);
                g++;
            }
            log("MA4 L15 sz=" + st15.value.fontSize.toFixed(1) + " lines=" + linesOf15());
        } catch (eM) { log("MA4 L15 ERR " + eM); }

        // TD_4 L9: body was crushed by the fitter (~38.5 vs delivered ~47) - restore,
        // and L16 "Utilisez la plateforme TecDoc." back to one line.
        try {
            var td4 = findComp("CAT+DATA_TecDoc_4");
            var st9 = stOf(td4.layer(9));
            var d9 = st9.value;
            var cr9 = d9.characterRange(0, d9.text.length);
            cr9.fontSize = 47;
            st9.setValue(d9);
            log("TD4 L9 sz -> 47");
            var st16 = stOf(td4.layer(16));
            function lines16() {
                var d = st16.value;
                var lead = d.leading;
                if (!lead || lead <= 0 || d.autoLeading) lead = d.fontSize * 1.2;
                var r = td4.layer(16).sourceRectAtTime(4.6, false);
                return Math.round(r.height / lead);
            }
            var h = 0;
            while (lines16() > 1 && h < 15) {
                var d16 = st16.value;
                var cr16 = d16.characterRange(0, d16.text.length);
                cr16.fontSize = d16.fontSize - 2;
                st16.setValue(d16);
                h++;
            }
            log("TD4 L16 sz=" + st16.value.fontSize.toFixed(1) + " lines=" + lines16());
        } catch (eT4) { log("TD4 L9/16 ERR " + eT4); }

        curlyLayer(findComp("CAT+DATA_API Feed_2"), "outil de", "AF2-outil");
        curlyLayer(findComp("API Feed_Benefits_EN"), "outil de", "AFB-outil");
        curlyLayer(findComp("CAT+DATA_API Feed_3"), "information produit", "AF3-info");
        curlyLayer(findComp("Range analyzer_Benefits_EN"), "assortiment", "RAB-assort");

        app.project.save();
        log("SAVED");
    } catch (eAll) { log("ERROR " + eAll.toString()); }
    try {
        var f = new File(out); f.encoding = "UTF-8"; f.open("w"); f.write(res.join("\n")); f.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
