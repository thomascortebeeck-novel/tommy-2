// FR surgical fixes, audit pass 2026-08-26 (remaining 16 comps).
// Items: MA_1 (remove REPRESENTANT, top-block re-break+size), MA_4 (title re-break,
// bold potentiel), RA_4 (cyan title single line), RT_1 (title pair size), RT_2
// (split-headline seam -> "couvre"), TD_1 (bold payoff), TD_4 (dark title single
// line, search-bar fit), TD_5 (space before period), Benefits precomps (bold
// fidelity AF_5 / MA_5 / RA_6 / RT_4) + curly-apostrophe normalization on the
// layers being touched.
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/fix_fr_audit_0826_out.txt";
    var res = [];
    var AEP = "C:/Users/ThomasCortebeeck/wolf-video/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/FR_WL_AMF_2026_360 Tree_Connect pillar.aep";
    function log(s) { res.push(s); }

    var fontCache = {};
    function fontByPS(ps) {
        if (fontCache[ps] !== undefined) return fontCache[ps];
        var arr = null;
        try { arr = app.fonts.getFontsByPostScriptName(ps); } catch (e) {}
        fontCache[ps] = (arr && arr.length > 0) ? arr[0] : null;
        return fontCache[ps];
    }

    function findComp(sub) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name.indexOf(sub) >= 0) return it;
        }
        return null;
    }
    function stOf(ly) { try { return ly.property("ADBE Text Properties").property("ADBE Text Document"); } catch (e) { return null; } }

    // per-char style capture / reapply (for text edits on styled layers)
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
    // length-preserving char swaps (space<->\r, '->\u2019, " ."->". ")
    function swapChars(st, newText, tag) {
        var td = st.value;
        if (td.text.length !== newText.length) { log(tag + " LEN-MISMATCH " + td.text.length + " vs " + newText.length); return false; }
        var styles = capStyles(td);
        td.text = newText;
        st.setValue(td);
        td = st.value;
        putStyles(td, styles);
        st.setValue(td);
        log(tag + " swapped ok");
        return true;
    }
    function boldRange(st, from, to, ps, tag) {
        var fo = fontByPS(ps);
        if (!fo) { log(tag + " FONT-MISSING " + ps); return; }
        var td = st.value;
        var cr = td.characterRange(from, to);
        cr.fontObject = fo;
        st.setValue(td);
        log(tag + " " + ps + " " + from + ".." + to);
    }
    function curly(s) { return s.replace(/'/g, "\u2019"); }
    function setSize(st, sz) {
        var td = st.value;
        var cr = td.characterRange(0, td.text.length);
        cr.fontSize = sz;
        st.setValue(td);
    }
    function rectAt(ly, t) { return ly.sourceRectAtTime(t, false); }
    function linesOf(ly, st, t) {
        var td = st.value;
        var lead = td.leading;
        if (!lead || lead <= 0 || td.autoLeading) lead = td.fontSize * 1.2;
        var r = rectAt(ly, t);
        return Math.round(r.height / lead);
    }
    function inkRightComp(ly, c, t) {
        c.time = t;
        var r = rectAt(ly, t);
        var p = ly.sourcePointToComp([r.left + r.width, r.top]);
        return p[0];
    }

    try {
        var needOpen = true;
        try { if (app.project && app.project.file && app.project.file.fsName.indexOf("FR_WL_AMF") >= 0) needOpen = false; } catch (e0) {}
        if (needOpen) app.open(new File(AEP));

        // ---------- MA_1 ----------
        var ma1 = findComp("CAT+DATA_Market Analyzer_1");
        try {
            ma1.layer(6).enabled = false;
            log("MA1 L6 REPRESENTANT disabled");
        } catch (eA) { log("MA1 L6 ERR " + eA); }
        try {
            var st12 = stOf(ma1.layer(12));
            var t12 = st12.value.text; // "Un aperçu quantifié couvrant plus de"
            var bi = t12.indexOf(" couvrant");
            if (bi > 0) swapChars(st12, t12.substring(0, bi) + "\r" + t12.substring(bi + 1), "MA1 L12 break");
            // shrink until the 2 authored lines stop wrapping inside the real box
            var i1 = 0;
            while (linesOf(ma1.layer(12), st12, 4.2) > 2 && i1 < 25) { setSize(st12, st12.value.fontSize - 3); i1++; }
            log("MA1 L12 sz=" + st12.value.fontSize.toFixed(1) + " lines=" + linesOf(ma1.layer(12), st12, 4.2));
        } catch (eB) { log("MA1 L12 ERR " + eB); }

        // ---------- MA_4 ----------
        var ma4 = findComp("CAT+DATA_Market Analyzer_4");
        try {
            var st12b = stOf(ma4.layer(12));
            var tt = st12b.value.text; // "La cartographie de vos ventes"
            var bi2 = tt.indexOf(" de vos");
            if (bi2 > 0) swapChars(st12b, tt.substring(0, bi2) + "\r" + tt.substring(bi2 + 1), "MA4 L12 break");
            log("MA4 L12 lines=" + linesOf(ma4.layer(12), st12b, 3.9));
        } catch (eC) { log("MA4 L12 ERR " + eC); }

        // ---------- RA_4 : cyan title to a single line ----------
        var ra4 = findComp("CAT+DATA_Range Analyzer_4");
        try {
            var st4 = stOf(ra4.layer(4));
            var i2 = 0;
            while (linesOf(ra4.layer(4), st4, 3.0) > 1 && i2 < 25) { setSize(st4, st4.value.fontSize - 3); i2++; }
            log("RA4 L4 sz=" + st4.value.fontSize.toFixed(1) + " lines=" + linesOf(ra4.layer(4), st4, 3.0));
        } catch (eD) { log("RA4 L4 ERR " + eD); }

        // ---------- RT_1 : shrink title pair until cyan is one line ----------
        var rt1 = findComp("CAT+DATA_Reco Tool_1");
        try {
            var st5 = stOf(rt1.layer(5)), st6 = stOf(rt1.layer(6));
            var i3 = 0;
            while (linesOf(rt1.layer(5), st5, 3.9) > 1 && i3 < 25) {
                setSize(st5, st5.value.fontSize - 2);
                setSize(st6, st6.value.fontSize - 2);
                i3++;
            }
            log("RT1 L5/L6 sz=" + st5.value.fontSize.toFixed(1) + "/" + st6.value.fontSize.toFixed(1) +
                " cyanLines=" + linesOf(rt1.layer(5), st5, 3.9) + " whiteLines=" + linesOf(rt1.layer(6), st6, 3.9));
        } catch (eE) { log("RT1 ERR " + eE); }

        // ---------- RT_2 : split-headline seam ----------
        var rt2 = findComp("CAT+DATA_Reco Tool_2");
        try {
            var st15 = stOf(rt2.layer(15));
            var td15 = st15.value; td15.text = "couvre"; st15.setValue(td15);
            log("RT2 L15 -> couvre");
        } catch (eF) { log("RT2 ERR " + eF); }

        // ---------- TD_1 : bold payoff ----------
        var td1 = findComp("CAT+DATA_TecDoc_1");
        try {
            var st5b = stOf(td1.layer(5));
            var t5 = st5b.value.text;
            var qi = t5.indexOf("qui alimente");
            if (qi > 0) boldRange(st5b, qi, t5.length, "Titillium-Semibold", "TD1 L5 bold");
            else log("TD1 L5 phrase not found");
        } catch (eG) { log("TD1 ERR " + eG); }

        // ---------- TD_4 : dark title single line + search-bar fit ----------
        var td4 = findComp("CAT+DATA_TecDoc_4");
        try {
            var st5c = stOf(td4.layer(5));
            var t5c = st5c.value.text; // "pour une source\rde données"
            var ri = t5c.indexOf("\r");
            if (ri > 0) swapChars(st5c, t5c.substring(0, ri) + " " + t5c.substring(ri + 1), "TD4 L5 unbreak");
            var i4 = 0;
            while (linesOf(td4.layer(5), st5c, 11.7) > 1 && i4 < 25) { setSize(st5c, st5c.value.fontSize - 3); i4++; }
            // also cap ink width to the delivered ~1614 comp px (+ tolerance)
            var i4b = 0;
            while (inkRightComp(td4.layer(5), td4, 11.7) > 1900 && i4b < 15) { setSize(st5c, st5c.value.fontSize - 3); i4b++; }
            log("TD4 L5 sz=" + st5c.value.fontSize.toFixed(1) + " lines=" + linesOf(td4.layer(5), st5c, 11.7) +
                " right=" + inkRightComp(td4.layer(5), td4, 11.7).toFixed(0));
        } catch (eH) { log("TD4 L5 ERR " + eH); }
        try {
            var st12c = stOf(td4.layer(12));
            var i5 = 0;
            while (inkRightComp(td4.layer(12), td4, 4.6) > 1830 && i5 < 25) { setSize(st12c, st12c.value.fontSize - 2); i5++; }
            log("TD4 L12 sz=" + st12c.value.fontSize.toFixed(1) + " right=" + inkRightComp(td4.layer(12), td4, 4.6).toFixed(0));
            // fix straight apostrophes in the question box L8 while here
            var st8 = stOf(td4.layer(8));
            var t8 = st8.value.text;
            if (t8.indexOf("'") >= 0) swapChars(st8, curly(t8), "TD4 L8 curly");
        } catch (eI) { log("TD4 L12 ERR " + eI); }

        // ---------- TD_5 : "produits ." -> "produits. " ----------
        var td5 = findComp("CAT+DATA_TecDoc_5");
        try {
            var st8b = stOf(td5.layer(8));
            var t8b = st8b.value.text;
            var si = t8b.indexOf(" .");
            if (si > 0) {
                var nt = t8b.substring(0, si) + ". " + t8b.substring(si + 2);
                swapChars(st8b, nt, "TD5 L8 period");
            } else log("TD5 L8 ' .' not found");
        } catch (eJ) { log("TD5 ERR " + eJ); }

        // ---------- Benefits precomps : bold fidelity + curly apostrophes ----------
        function eachTextLayer(comp, fn) {
            for (var L = 1; L <= comp.numLayers; L++) {
                var st = stOf(comp.layer(L));
                if (st) fn(comp.layer(L), st, L);
            }
        }
        // AF_5: ", toujours d'actualité" back to Regular
        var afb = findComp("API Feed_Benefits_EN");
        if (afb) eachTextLayer(afb, function (ly, st, L) {
            var t = st.value.text;
            if (t.indexOf("toujours d") < 0) return;
            if (t.indexOf("'") >= 0) { swapChars(st, curly(t), "AFB L" + L + " curly"); t = st.value.text; }
            var fi = t.indexOf(" toujours");
            if (fi > 0) {
                var fo = fontByPS("Titillium-Regular");
                if (fo) { var td = st.value; var cr = td.characterRange(fi, t.length); cr.fontObject = fo; st.setValue(td); log("AFB L" + L + " regular " + fi + ".." + t.length); }
            }
        });
        // MA_5 + MA_4 handled here: bold "potentiel de croissance" wherever it appears
        var mab = findComp("Market analyzer_Benefits_EN");
        var potTargets = [mab, ma4];
        for (var p = 0; p < potTargets.length; p++) {
            if (!potTargets[p]) continue;
            eachTextLayer(potTargets[p], function (ly, st, L) {
                var t = st.value.text;
                var pi = t.indexOf("potentiel de croissance");
                if (pi < 0) return;
                boldRange(st, pi, pi + 23, "Titillium-Semibold", potTargets[p].name.substring(0, 20) + " L" + L + " potentiel");
                var t2 = st.value.text;
                if (t2.indexOf("'") >= 0) swapChars(st, curly(t2), potTargets[p].name.substring(0, 20) + " L" + L + " curly");
            });
        }
        // MA_5 "l'activité plus précise" apostrophes
        if (mab) eachTextLayer(mab, function (ly, st, L) {
            var t = st.value.text;
            if (t.indexOf("activité plus précise") >= 0 && t.indexOf("'") >= 0) swapChars(st, curly(t), "MAB L" + L + " curly-activite");
        });
        // RA_6: bold the qualifying clause
        var rab = findComp("Range analyzer_Benefits_EN");
        if (rab) eachTextLayer(rab, function (ly, st, L) {
            var t = st.value.text;
            if (t.indexOf("Revues de gammes") < 0) return;
            if (t.indexOf("'") >= 0) { swapChars(st, curly(t), "RAB L" + L + " curly"); t = st.value.text; }
            var qi2 = t.indexOf("qui s");
            var ei = t.indexOf("roulant");
            if (qi2 > 0 && ei > 0) boldRange(st, qi2, ei + 7, "Titillium-Semibold", "RAB L" + L + " clause");
        });
        // RT_4: bold l'assurance + l'autonomie
        var rtb = findComp("Reco Tool_Benefits_EN");
        if (rtb) eachTextLayer(rtb, function (ly, st, L) {
            var t = st.value.text;
            if (t.indexOf("assurance et de l") < 0) return;
            if (t.indexOf("'") >= 0) { swapChars(st, curly(t), "RTB L" + L + " curly"); t = st.value.text; }
            var a1 = t.indexOf("l\u2019assurance");
            var a2 = t.indexOf("l\u2019autonomie");
            if (a1 >= 0) boldRange(st, a1, a1 + 11, "Titillium-Semibold", "RTB L" + L + " assurance");
            if (a2 >= 0) boldRange(st, a2, a2 + 11, "Titillium-Semibold", "RTB L" + L + " autonomie");
        });
        // TD_2 body: curly apostrophes
        var td2 = findComp("CAT+DATA_TecDoc_2");
        if (td2) eachTextLayer(td2, function (ly, st, L) {
            var t = st.value.text;
            if (t.indexOf("exhaustivité") >= 0 && t.indexOf("'") >= 0) swapChars(st, curly(t), "TD2 L" + L + " curly");
        });

        app.project.save();
        log("SAVED");
    } catch (eAll) { log("ERROR " + eAll.toString()); }
    try {
        var f = new File(out); f.encoding = "UTF-8"; f.open("w"); f.write(res.join("\n")); f.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
