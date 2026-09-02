// apply_it_0829_fixes.jsx - IT ENABLE feedback fixes, 2026-08-29.
// Every "text" op below was checked against the CURRENT aep text first (dumped
// via probe_it_enable_0829.jsx) - several of the old triage's requested edits
// turn out to be ALREADY APPLIED (current text already matches the reviewer's
// ask), and are skipped here rather than reapplied as no-ops. TS3's icon
// overlap uses the corridor-fit method proven on RU (a plain rightward shift
// is NOT enough - the label is wider than the gap between the two icon
// columns, so it must shrink to fit).
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var FOLDER = REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Enable pillar folder/";
    var out = REPO + "/01_work/apply_it_0829_fixes_out.txt";
    var LANG = "IT";
    var res = [];
    var errors = 0;
    function log(s) { res.push(s); }
    function fail(s) { res.push("FAIL: " + s); errors++; }
    function canon(s) {
        s = String(s === null || s === undefined ? "" : s);
        var o = "", parts = s.replace(/\x03/g, "\r").split("\r");
        for (var i = 0; i < parts.length; i++) o += (i ? " / " : "") + parts[i].replace(/^\s+|\s+$/g, "");
        return o.replace(/^\s+|\s+$/g, "");
    }
    function findComp(name) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === name) return it;
        }
        return null;
    }
    function stOf(ly) {
        try { return ly.property("ADBE Text Properties").property("ADBE Text Document"); }
        catch (e) { return null; }
    }
    function runsOf(v) {
        var runs = [], n = v.text.length, i = 0;
        if (n === 0) return runs;
        while (i < n) {
            var st = v.characterRange(i, i + 1);
            var fs = st.fontSize, fnt = st.font, j = i + 1;
            while (j < n) {
                var s2 = v.characterRange(j, j + 1);
                if (s2.fontSize !== fs || s2.font !== fnt) break;
                j++;
            }
            runs.push({ from: i, to: j, size: fs, font: fnt });
            i = j;
        }
        return runs;
    }
    function centerYcomp(ly, t) {
        var r;
        try { r = ly.sourceRectAtTime(t, false); } catch (e) { return null; }
        if (!r) return null;
        var p1, p2;
        try {
            p1 = ly.sourcePointToComp([r.left, r.top]);
            p2 = ly.sourcePointToComp([r.left + r.width, r.top + r.height]);
        } catch (e2) { return null; }
        return { l: Math.min(p1[0], p2[0]), r: Math.max(p1[0], p2[0]) };
    }
    function textOp(comp, layerIdx, oldText, newText, tag) {
        var ly = comp.layer(layerIdx);
        var td = stOf(ly);
        if (!td) { fail(tag + ": not a text layer"); return; }
        var v = td.value;
        if (canon(v.text) !== canon(oldText)) {
            fail(tag + ": current text differs from expected.\n      aep : " + canon(v.text) +
                 "\n      plan: " + canon(oldText));
            return;
        }
        if (canon(v.text) === canon(newText)) { log("NOOP " + tag + ": already correct"); return; }
        var keep = runsOf(v);
        v.text = newText;
        td.setValue(v);
        var v2 = td.value;
        for (var q = 0; q < keep.length; q++) {
            var toQ = Math.min(keep[q].to, v2.text.length);
            if (keep[q].from >= toQ) continue;
            v2.characterRange(keep[q].from, toQ).fontSize = keep[q].size;
            v2.characterRange(keep[q].from, toQ).font = keep[q].font;
        }
        // tail past old length keeps the last run's style
        if (newText.length > oldText.length && keep.length > 0) {
            var last = keep[keep.length - 1];
            v2.characterRange(last.from, v2.text.length).fontSize = last.size;
            v2.characterRange(last.from, v2.text.length).font = last.font;
        }
        td.setValue(v2);
        log("SET " + tag + " -> \"" + newText.replace(/\r/g, " | ") + "\"");
    }

    try {
        var want = LANG + "_WL_AMF_2026_360 Tree_Enable pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) app.open(new File(FOLDER + want));
        log("project=" + decodeURI(app.project.file.name));

        var cv1 = findComp("IT_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Co-Visits_1");
        if (cv1) textOp(cv1, 9, "Uno specialista in lubrificanti Wolf che affianca il tuo team di vendita durante le visite ai clienti.",
            "Uno specialista Wolf affianca il tuo team durante le visite ai clienti.", "CV1 L9 (@f100)");
        else fail("Co-Visits_1 not found");

        var cv2 = findComp("IT_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Co-Visits_2");
        if (cv2) textOp(cv2, 6, "Insieme, adeguiamo gli obiettivi e la frequenza delle visite ai tuoi obiettivi.",
            "Insieme, adeguiamo gli obiettivi e la frequenza delle visite in base alle vostre esigenze.", "CV2 L6 (@f300)");
        else fail("Co-Visits_2 not found");

        var cv4 = findComp("IT_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Co-Visits_4");
        if (cv4) {
            textOp(cv4, 8, "UN PRODOTTO E UN MARCHIO\rFACILI DA INTRODURRE",
                "UN PRODOTTO ED UN MARCHIO\rFACILI DA INTRODURRE.", "CV4 L8 (@f66)");
            textOp(cv4, 4, "Dando ai clienti maggiore\rfiducia quando decidono di\rcambiare marchio.",
                "Dando ai clienti maggiore fiducia quando decidono di cambiare marchio.", "CV4 L4 (@f267)");
        } else fail("Co-Visits_4 not found");

        var lub2 = findComp("IT_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Lubriscan Oil Analysis_2");
        if (lub2) textOp(lub2, 7,
            "Progettato per le autovetture,\rma anche per i settori dei trasporti, minerario,\redilizio, della movimentazione terra,\rforestale e agricolo.",
            "Progettata per autovetture e mezzi pesanti On-Road ed Off-Road", "Lub2 L7 (@f70)");
        else fail("Lubriscan Oil Analysis_2 not found");

        var lub4 = findComp("IT_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Lubriscan Oil Analysis_4");
        if (lub4) textOp(lub4, 5, "COMPETENZA\rDI LABORATORIO INDIPENDENTE",
            "RISULTATI GARANTITI DA UN\rLABORATORIO INDIPENDENTE", "Lub4 L5 (@f142, FORCED)");
        else fail("Lubriscan Oil Analysis_4 not found");

        var ts2 = findComp("IT_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Technical Services_2");
        if (ts2) {
            textOp(ts2, 7, "CONTATTA DIRETTAMENTE\rI NOSTRI SPECIALISTI\rIN LUBRIFICAZIONE",
                "CONTATTA DIRETTAMENTE\rI NOSTRI SPECIALISTI", "TS2 L7 (@f92)");
            textOp(ts2, 4, "Contatta gli specialisti di Wolf per ricevere consigli esperti sui prodotti e assistenza tecnica.",
                "Contatta gli specialisti Wolf per ricevere consigli su prodotti ed assistenza tecnica.", "TS2 L4 (@f92)");
        } else fail("Technical Services_2 not found");

        var ts4 = findComp("IT_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Technical Services_4");
        if (ts4) textOp(ts4, 10, "Ogni richiesta e raccomandazione viene registrata in modo univoco e documentata.",
            "Ogni richiesta e raccomandazione viene documentata e registrata in modo univoco.", "TS4 L10 (@f91)");
        else fail("Technical Services_4 not found");

        var pot4 = findComp("IT_WL_AMF26_360Tree_HOME-ENABLE-TRAINING_P&O Training_4");
        if (pot4) textOp(pot4, 8, "FORMA IL FORMATORE", "TRAIN THE TRAINER", "P&O4 L8 (@f300)");
        else fail("P&O Training_4 not found");

        var pta2 = findComp("IT_WL_AMF26_360Tree_HOME-ENABLE-TRAINING_PTA_2");
        if (pta2) textOp(pta2, 5,
            "I moduli basati sul cloud trattano la tecnologia della lubrificazione, i segmenti di veicoli e la conoscenza della gamma di prodotti.",
            "I moduli trattano tutte le tecnologie sulla lubrificazione, i vari segmenti dei veicoli e la conoscenza della gamma prodotti.", "PTA2 L5 (@f138)");
        else fail("PTA_2 not found");

        var pta4 = findComp("IT_WL_AMF26_360Tree_HOME-ENABLE-TRAINING_PTA_4");
        if (pta4) textOp(pta4, 4,
            "Ideale per compensare\ril ricambio del personale e mantenere\run livello uniforme di conoscenze tecniche\re di prodotto tra i vari team.",
            "Ideale per compensare\ril ricambio del personale e mantenere\run livello uniforme di conoscenze tecniche e di prodotto tra i vari team.", "PTA4 L4 (@f325)");
        else fail("PTA_4 not found");

        // ===== Technical Services_3 (FORCED): icon overlap, same corridor-fit
        // method that worked for RU - a plain shift is not enough. =====
        var ts3 = findComp("IT_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Technical Services_3");
        if (!ts3) fail("Technical Services_3 not found");
        else {
            var t3 = ts3.duration * 0.6;
            var l12 = ts3.layer(12), l13 = ts3.layer(13);
            var l8icon = ts3.layer(8), l9icon = ts3.layer(9), l10icon = ts3.layer(10), l11icon = ts3.layer(11);
            var td12 = stOf(l12), td13 = stOf(l13);
            if (!td12 || !td13) fail("TS3 L12/L13 not text");
            else {
                // L12 (right label) - just needs to clear its own icon column
                var c12 = centerYcomp(l12, t3), c9 = centerYcomp(l9icon, t3);
                var overlap12 = c9.r - c12.l;
                if (overlap12 > 0) {
                    var pos12 = l12.property("ADBE Transform Group").property("ADBE Position");
                    var v0 = pos12.value;
                    pos12.setValue([v0[0] + overlap12 + 20, v0[1], v0[2]]);
                    log("TS3 L12 moved dx=+" + (overlap12 + 20).toFixed(1) + " (was overlapping icon by " + overlap12.toFixed(1) + "px)");
                } else log("TS3 L12: no overlap (" + overlap12.toFixed(1) + "), left as is");

                // L13 (left label) - corridor between L11(left icon) and L9(right icon)
                var c11 = centerYcomp(l11icon, t3), c9b = centerYcomp(l9icon, t3);
                var corridorL = c11.r + 15, corridorR = c9b.l - 15, corridorW = corridorR - corridorL;
                log("TS3 corridor for L13: [" + corridorL.toFixed(1) + "," + corridorR.toFixed(1) + "] width=" + corridorW.toFixed(1));
                var size = 93.0, fitted = false;
                for (var iter = 0; iter < 40; iter++) {
                    var vv = td13.value;
                    vv.characterRange(0, vv.text.length).fontSize = size;
                    td13.setValue(vv);
                    var m = centerYcomp(l13, t3);
                    if (m && m.r - m.l <= corridorW) { fitted = true; break; }
                    size = Math.round((size - 1) * 10) / 10;
                    if (size < 30) break;
                }
                log("TS3 L13 shrunk to fontSize=" + size.toFixed(1) + (fitted ? " (fits)" : " (WARNING exhausted)"));
                var mNow = centerYcomp(l13, t3);
                var dx = (corridorL + corridorR) / 2 - (mNow.l + mNow.r) / 2;
                var pos13 = l13.property("ADBE Transform Group").property("ADBE Position");
                var v13 = pos13.value;
                pos13.setValue([v13[0] + dx, v13[1], v13[2]]);
                log("TS3 L13 recentred dx=" + dx.toFixed(1));
                // match L12 size for uniform sibling sizing
                var v12b = td12.value;
                v12b.characterRange(0, v12b.text.length).fontSize = size;
                td12.setValue(v12b);
                log("TS3 L12 matched fontSize=" + size.toFixed(1) + " for uniform sibling size");
            }
        }

        log("\nERRORS=" + errors);
        if (errors === 0) { app.project.save(); log("SAVED"); }
        else { log("NOT SAVED - fix the FAIL lines above and re-run"); }
    } catch (eAll) { log("ERROR " + eAll.toString() + " line " + eAll.line); }
    try {
        var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w");
        fo.write(res.join("\n")); fo.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
