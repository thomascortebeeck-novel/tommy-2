// Localize an EN project (v2): text + style runs (font/size/leading/color),
// RU font map, point-text re-breaking, box widening / hard-width scaling,
// dependent-layer reflow, animator percent-range fixes, comp renames, save-as.
// Job: <repo>/01_work/ae_localize_job.json (found relative to this script)
(function () {
    var JOB = File($.fileName).parent.parent.fsName + "/ae_localize_job.json";

    function readFile(p) { var f = new File(p); f.encoding = "UTF-8"; f.open("r"); var s = f.read(); f.close(); return s; }
    function writeFile(p, s) { var f = new File(p); f.encoding = "UTF-8"; f.open("w"); f.write(s); f.close(); }
    function esc(s) {
        if (s === null || s === undefined) return "null";
        s = String(s); var o = "";
        for (var i = 0; i < s.length; i++) {
            var c = s.charAt(i), d = s.charCodeAt(i);
            if (c === '"') o += '\\"'; else if (c === "\\") o += "\\\\";
            else if (c === "\n") o += "\\n"; else if (c === "\r") o += "\\r";
            else if (d < 32) o += "\\u" + ("0000" + d.toString(16)).slice(-4); else o += c;
        }
        return '"' + o + '"';
    }
    function J(v) {
        if (v === null || v === undefined) return "null";
        if (typeof v === "number") return isFinite(v) ? String(Math.round(v * 100) / 100) : "null";
        if (typeof v === "boolean") return String(v);
        if (typeof v === "string") return esc(v);
        if (v instanceof Array) { var p = []; for (var i = 0; i < v.length; i++) p.push(J(v[i])); return "[" + p.join(",") + "]"; }
        var kv = []; for (var k in v) if (v.hasOwnProperty(k)) kv.push(esc(k) + ":" + J(v[k]));
        return "{" + kv.join(",") + "}";
    }
    function merge(a, b) {
        var o = {};
        for (var k in a) if (a.hasOwnProperty(k)) o[k] = a[k];
        for (var k2 in b) if (b.hasOwnProperty(k2)) o[k2] = b[k2];
        return o;
    }

    var fontCache = {};
    var missingFonts = {};
    function fontByPS(ps) {
        if (fontCache[ps] !== undefined) return fontCache[ps];
        var arr = null;
        try { arr = app.fonts.getFontsByPostScriptName(ps); } catch (e) {}
        fontCache[ps] = (arr && arr.length > 0) ? arr[0] : null;
        if (fontCache[ps] === null) missingFonts[ps] = true;
        return fontCache[ps];
    }

    function applyRuns(td, runs, fontMap, textLen, scale) {
        scale = scale || 1;
        for (var i = 0; i < runs.length; i++) {
            var r = runs[i];
            var end = (i + 1 < runs.length) ? runs[i + 1].s : textLen;
            if (end <= r.s || r.s >= textLen) continue;
            if (end > textLen) end = textLen;
            var cr = td.characterRange(r.s, end);
            var fo = fontByPS(fontMap[r.font] || r.font);
            if (fo) cr.fontObject = fo;
            cr.fontSize = r.size * scale;
            try {
                if (r.leading !== null && r.leading !== undefined && r.leading !== "auto") {
                    cr.leading = r.leading * scale;
                }
            } catch (eL) {}
            try { if (r.color) cr.fillColor = [r.color[0], r.color[1], r.color[2]]; } catch (eC) {}
        }
        return td;
    }

    function setTextAndRuns(stProp, keyIndex, newText, runs, fontMap, scale) {
        if (keyIndex) {
            var ktd = stProp.keyValue(keyIndex);
            ktd.text = newText;
            stProp.setValueAtKey(keyIndex, ktd);
            ktd = stProp.keyValue(keyIndex);
            applyRuns(ktd, runs, fontMap, newText.length, scale);
            stProp.setValueAtKey(keyIndex, ktd);
        } else {
            var td = stProp.value;
            td.text = newText;
            stProp.setValue(td);
            td = stProp.value;
            applyRuns(td, runs, fontMap, newText.length, scale);
            stProp.setValue(td);
        }
    }

    // add a delta to a 2-D property that may be KEYFRAMED (pill widths are
    // animated to the EN words) — setValue on a keyframed prop only pokes one
    // time and leaves the keys, so bump every key instead.
    function bumpXY(prop, dx, dy) {
        if (prop.numKeys > 0) {
            for (var bk = 1; bk <= prop.numKeys; bk++) {
                var kv = prop.keyValue(bk);
                prop.setValueAtKey(bk, [kv[0] + dx, kv[1] + dy]);
            }
        } else {
            var pv = prop.value;
            prop.setValue([pv[0] + dx, pv[1] + dy]);
        }
    }

    function measure(layer, comp) {
        var t = Math.max(layer.inPoint + 0.01, Math.min(layer.outPoint, comp.duration) - 0.3);
        if (t >= comp.duration) t = comp.duration - 0.05;
        comp.time = t;
        var r = layer.sourceRectAtTime(t, false);
        var bl = layer.sourcePointToComp([r.left, r.top + r.height]);
        var tr = layer.sourcePointToComp([r.left + r.width, r.top]);
        return { t: t, rect: r, bottomComp: bl[1], rightComp: tr[0], leftComp: bl[0], topComp: tr[1] };
    }

    // ---- Fix 6: find the bullet icon this text belongs to.
    //
    // Wolf raised this 7x on ES ("text must always be aligned to the middle of
    // the checkmark icon", "Not all text is aligned to the middle of the icons.
    // Only the first one.") and the RU reviewer twice, independently. Centring
    // on the EN TEXT BLOCK - which is what recenterY does - drifts off the icon
    // as soon as a translation takes an extra line, because the block grows
    // downward while the icon stays put. That is exactly why it hits SOME
    // bullets in a list and not others.
    //
    // The icon is a sibling sitting to the LEFT of the text, vertically
    // overlapping it. Returns the icon's vertical centre in comp space, or null.
    function findIconCenterY(layer, comp, m) {
        var best = null, bestGap = 1e9;
        // The header and the Main menu button are not bullet rows - they carry an
        // icon but their text is positioned by design, so leave them alone.
        var cn = "";
        try { cn = String(comp.name || ""); } catch (eCn) {}
        if (/^HEADER_|^Button_Main menu/i.test(cn)) return null;
        for (var i = 1; i <= comp.numLayers; i++) {
            var L = comp.layer(i);
            if (L === layer || !L.enabled) continue;
            var nm = "";
            try { nm = String(L.name || ""); } catch (eN) {}
            var sc = "";
            try { if (L.source && L.source.name) sc = String(L.source.name); } catch (eS) {}
            // Icons in this project are precomps named WL_ICON_* (checkmark,
            // etc). Matching on name keeps this from grabbing background art.
            if (!/ICON/i.test(nm) && !/ICON/i.test(sc)) continue;
            // ...but NOT the navigation icons or the main-menu home icon. Those
            // sit beside the top-left header and the Main menu button, neither of
            // which is a bullet row, and centring on them moved copy nobody
            // complained about (the Main menu button shifted 8px on the first
            // run). Wolf's notes are all about the CHECKMARK and USP icons.
            if (/ICON_NAV|home icon/i.test(nm) || /ICON_NAV/i.test(sc)) continue;
            var im = null;
            try { im = measure(L, comp); } catch (eM) { continue; }
            if (!im) continue;
            // must sit to the LEFT of the text, not overlap it horizontally
            if (im.rightComp > m.leftComp + 8) continue;
            var gap = m.leftComp - im.rightComp;
            if (gap < 0 || gap > 400) continue;
            // must share vertical band with the text, or it belongs to another row
            var icy = (im.topComp + im.bottomComp) / 2;
            if (icy < m.topComp - 120 || icy > m.bottomComp + 120) continue;
            if (gap < bestGap) { bestGap = gap; best = icy; }
        }
        return best;
    }

    function shiftLayerY(lyr, dy) {
        var pos = lyr.property("ADBE Transform Group").property("ADBE Position");
        if (pos.dimensionsSeparated) {
            var py = lyr.property("ADBE Transform Group").property("ADBE Position_1");
            if (py.numKeys > 0) { for (var k = 1; k <= py.numKeys; k++) py.setValueAtKey(k, py.keyValue(k) + dy); }
            else py.setValue(py.value + dy);
        } else if (pos.numKeys > 0) {
            for (var k2 = 1; k2 <= pos.numKeys; k2++) {
                var v = pos.keyValue(k2);
                pos.setValueAtKey(k2, v.length > 2 ? [v[0], v[1] + dy, v[2]] : [v[0], v[1] + dy]);
            }
        } else {
            var v2 = pos.value;
            pos.setValue(v2.length > 2 ? [v2[0], v2[1] + dy, v2[2]] : [v2[0], v2[1] + dy]);
        }
    }

    function longestWord(text) {
        var words = text.split(/[\s\r\n]+/);
        var best = "";
        for (var i = 0; i < words.length; i++) if (words[i].length > best.length) best = words[i];
        return best;
    }

    function measureWordWidth(stProp, layer, comp, word, style, fontMap) {
        // temporarily swap in the single word to get its exact drawn width
        var td = stProp.value;
        var savedBox = td.boxText ? [td.boxTextSize[0], td.boxTextSize[1]] : null;
        var savedText = td.text;
        td.text = word;
        if (savedBox) td.boxTextSize = [4000, 800];
        stProp.setValue(td);
        var td2 = stProp.value;
        try {
            var cr = td2.characterRange(0, word.length);
            var fo = fontByPS(fontMap[style.font] || style.font);
            if (fo) cr.fontObject = fo;
            cr.fontSize = style.size;
        } catch (e) {}
        stProp.setValue(td2);
        var r = layer.sourceRectAtTime(comp.time, false);
        var w = r.width;
        // caller restores full text afterwards
        return w;
    }

    function balancedLines(flatText, nLines) {
        var words = flatText.split(" ");
        if (nLines <= 1 || words.length <= 1) return [flatText];
        var total = flatText.length;
        var target = Math.ceil(total / nLines);
        var lines = [], cur = "";
        for (var i = 0; i < words.length; i++) {
            var cand = cur === "" ? words[i] : cur + " " + words[i];
            if (cand.length > target && cur !== "" && lines.length < nLines - 1) {
                lines.push(cur);
                cur = words[i];
            } else cur = cand;
        }
        if (cur !== "") lines.push(cur);
        return lines;
    }

    function main() {
        var job = eval("(" + readFile(JOB) + ")");
        var report = { edits: [], fit: [], errors: [], missingFonts: [], reflows: [], animFixes: [], groups: [], enables: [] };
        var groups = {};

        app.beginSuppressDialogs();
        try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (e0) {}
        app.open(new File(job.sourceProject));

        var byLayer = {};
        for (var i = 0; i < job.edits.length; i++) {
            var e = job.edits[i];
            var key = e.compId + "|" + e.layerIndex;
            if (!byLayer[key]) byLayer[key] = [];
            byLayer[key].push(e);
        }

        var enMetrics = {};   // compId|idx -> {bottomComp, rect, lineCount}

        for (var key in byLayer) {
            if (!byLayer.hasOwnProperty(key)) continue;
            var edits = byLayer[key];
            var comp = app.project.itemByID(edits[0].compId);
            if (!comp || !(comp instanceof CompItem)) { report.errors.push("comp not found: " + edits[0].compId); continue; }
            var layer = comp.layer(edits[0].layerIndex);
            if (!layer) { report.errors.push("layer missing: " + key); continue; }
            var stProp = null;
            try { stProp = layer.property("Source Text"); } catch (eS) {}
            if (!stProp) { report.errors.push("not a text layer: " + key); continue; }

            // EN geometry + line count before edit
            var enM = null, enLineCount = 1;
            try {
                enM = measure(layer, comp);
                var enTD = stProp.value;
                var enText = enTD.text;
                enLineCount = enText.split(/[\r\x03]/).length;
                var enFLW = null;
                try {
                    var bl = enTD.baselineLocs;
                    if (bl && bl.length >= 4) enFLW = Math.abs(bl[2] - bl[0]);
                } catch (eB) {}
                enMetrics[key] = { bottomComp: enM.bottomComp, rightComp: enM.rightComp,
                                   leftComp: enM.leftComp, topComp: enM.topComp,
                                   width: enM.rect.width, lineCount: enLineCount,
                                   firstLineW: enFLW };
            } catch (eM) {}

            // Expression-driven Source Text = the animated counters. The
            // expression regenerates the text every frame, so a static text
            // edit can never stick — and a newText LONGER than the current
            // value even THROWS on the style-run apply, which killed the whole
            // auto group pass on Range Analyzer_3 (NL, 2026-08-25). Number
            // formats for these layers go through job.exprs (the _expr
            // override) instead; skip text/runs/fit here entirely.
            var hasExpr = false;
            try { hasExpr = (stProp.expressionEnabled && stProp.expression !== ""); } catch (eXq) {}
            if (hasExpr) {
                for (var xe = 0; xe < edits.length; xe++) {
                    report.edits.push({ comp: comp.name, layer: edits[xe].layerIndex,
                                        key: 0, ok: true, skippedExprText: true });
                }
                continue;
            }

            var isKeyframed = false;
            for (var ei = 0; ei < edits.length; ei++) {
                var ed = edits[ei];
                var newText = ed.newText.replace(/\n/g, "\r");
                try {
                    if (ed.keyIndex) isKeyframed = true;
                    setTextAndRuns(stProp, ed.keyIndex, newText, ed.runs, job.fontMap || {}, 1);
                    report.edits.push({ comp: comp.name, layer: ed.layerIndex, key: ed.keyIndex || 0, ok: true });
                } catch (eA) {
                    report.errors.push("edit failed " + comp.name + " L" + ed.layerIndex +
                                       (ed.keyIndex ? " K" + ed.keyIndex : "") + ": " + eA.toString());
                    continue;
                }

                // animator percent-range fix (dim/highlight boundaries)
                if (ed.animFix && ed.animFix.tailChars) {
                    try {
                        var len = newText.length;
                        var pct = (len - ed.animFix.tailChars) / len * 100;
                        var anims = layer.property("ADBE Text Properties").property("ADBE Text Animators");
                        for (var a = 1; a <= anims.numProperties; a++) {
                            var sels = anims.property(a).property("ADBE Text Selectors");
                            for (var s = 1; s <= sels.numProperties; s++) {
                                var names = ["ADBE Text Percent Start", "ADBE Text Percent End"];
                                for (var pn = 0; pn < names.length; pn++) {
                                    var pp = sels.property(s).property(names[pn]);
                                    if (!pp) continue;
                                    if (pp.numKeys > 0) {
                                        for (var k2 = 1; k2 <= pp.numKeys; k2++) {
                                            var v = pp.keyValue(k2);
                                            if (v > 5 && v < 99.9) pp.setValueAtKey(k2, pct);
                                        }
                                    } else if (pp.value > 5 && pp.value < 99.9) {
                                        pp.setValue(pct);
                                    }
                                }
                            }
                        }
                        report.animFixes.push({ comp: comp.name, layer: ed.layerIndex, pct: pct });
                    } catch (eAn) {
                        report.errors.push("animFix failed " + comp.name + " L" + ed.layerIndex + ": " + eAn.toString());
                    }
                }
            }

            if (isKeyframed || !enM) continue;

            // ---------- auto-fit ----------
            try {
                var fit = merge(job.fit || {}, edits[0].fit || {});
                var minScale = fit.minFontScale || 0.72;
                var maxBottom = Math.min(comp.height - (fit.bottomMargin || 56), enM.bottomComp + (fit.allowGrowDown !== undefined ? fit.allowGrowDown : 130));
                var maxRight = comp.width - (fit.sideMargin || 40);
                var runs = edits[0].runs;
                var newText2 = edits[0].newText.replace(/\n/g, "\r");
                var maxRunSize = 0, mainStyle = runs[0];
                for (var r3 = 0; r3 < runs.length; r3++) if (runs[r3].size > maxRunSize) { maxRunSize = runs[r3].size; mainStyle = runs[r3]; }

                var td4 = stProp.value;
                var isBox = td4.boxText;
                var isCenter = false;
                try { isCenter = (td4.justification === ParagraphJustification.CENTER_JUSTIFY); } catch (eJ0) {}
                var origBox = isBox ? [td4.boxTextSize[0], td4.boxTextSize[1]] : null;

                // ---- container edges ------------------------------------
                // The COMP edge is not the container. Every one of these
                // layouts sits inside card art, so a box widened to the comp
                // margin runs straight out through the card - which is exactly
                // how "hou je kennis op peil," ended up outside its card on
                // NL PTA_1. For box text the EN box IS the wrap boundary the
                // designer drew for that card, so treat its edges as the
                // container and never grow past them.
                //
                // Bounded in both directions on purpose: never tighter than
                // where the EN render itself draws ink (a long EN word may
                // legitimately overhang its box), never wider than the comp
                // margin. Worst case this degrades to the old behaviour.
                var fitRecInkR = false;
                var containerRight = fit.maxRightPx || maxRight;
                var containerLeft = (fit.maxLeftPx !== undefined) ? fit.maxLeftPx : (fit.sideMargin || 40);
                function boxEdgesComp(w) {
                    var bp = stProp.value.boxTextPos;
                    var eL = layer.sourcePointToComp([bp[0], bp[1]])[0];
                    var eR = layer.sourcePointToComp([bp[0] + w, bp[1]])[0];
                    return [Math.min(eL, eR), Math.max(eL, eR)];
                }
                // how much WIDTH the box may still take, in box-width px
                function widenHeadroom() {
                    if (!isBox) return 0;
                    var e = boxEdgesComp(stProp.value.boxTextSize[0]);
                    var h = containerRight - e[1];
                    // a centred box grows both ways, so the tighter side rules
                    if (isCenter) h = Math.min(h, e[0] - containerLeft) * 2;
                    return Math.max(0, h);
                }
                if (isBox && !fit.maxRightPx) {
                    var enEdges = boxEdgesComp(origBox[0]);
                    containerRight = Math.min(containerRight,
                                              Math.max(enEdges[1] + (fit.boxEdgeTolerance || 4),
                                                       enM.rightComp));
                    containerLeft = Math.max(containerLeft, Math.min(enEdges[0], enM.leftComp));
                    maxRight = containerRight;
                }

                // ---- a bound tighter than EN's own ink is not a container ---
                // The clamp above ("never tighter than where the EN render
                // itself draws ink") only ever ran for BOX text. Point text kept
                // maxRight = comp.width - sideMargin, and a great many of these
                // layers live inside precomps positioned off to the right: on
                // ES Market Analyzer_1 the EN text itself measures rightComp
                // 4418 on a 2160-wide comp. So the fitter chased an impossible
                // bound and the final contain: pass crushed the layer to the
                // hardMinScale floor - 23 ES CONNECT layers, ALL of them at
                // 0.55, and 19 of the 23 already NARROWER than EN.
                //
                // That is Wolf's most repeated note ("font size needs to
                // increase as original version") with a one-line cause. EN is
                // the reference: whatever room EN's ink occupies is by
                // definition available.
                if (enM) {
                    var inkTol = (fit.boxEdgeTolerance || 4);
                    if (maxRight < enM.rightComp + inkTol) {
                        maxRight = enM.rightComp + inkTol;
                        containerRight = Math.max(containerRight, maxRight);
                        fitRecInkR = true;
                    }
                }

                var fitRec = { comp: comp.name, layer: edits[0].layerIndex, actions: [], scale: 1 };
                if (fitRecInkR) fitRec.actions.push("inkClampRight");

                // ---- vertical container ---------------------------------
                // The same rule as the horizontal edges above, applied to the
                // axis that never got it. maxBottom was enBottom + a FLAT
                // allowGrowDown (130 px), which is neither the card nor the
                // neighbour: far too tight where the designer left a real gap
                // (API Feed_1's bullets shrank ~40% into empty space) and far
                // too loose where they did not (Market Analyzer_3's headline
                // grew a third line straight under the sliding pill, and
                // API Feed_4's card spilled its last line out of the bottom in
                // ES, FR, DE and RU alike). The EN box already carries the
                // answer: its bottom edge is the vertical room the designer
                // drew for that card.
                //
                // Clamped in both directions, exactly like containerRight:
                // never tighter than where the EN render actually ends its ink,
                // never looser than the comp margin - so a misread box degrades
                // to the old behaviour rather than to a wrong render.
                function boxBottomComp(h) {
                    var bp = stProp.value.boxTextPos;
                    return layer.sourcePointToComp([bp[0], bp[1] + h])[1];
                }
                var containerBottom = null;
                if (fit.maxBottomPx !== undefined) {
                    containerBottom = fit.maxBottomPx;
                } else if (isBox && fit.useBoxBottom !== false && origBox) {
                    var enBoxBot = boxBottomComp(origBox[1]);
                    containerBottom = Math.min(
                        comp.height - (fit.bottomMargin || 56),
                        Math.max(enBoxBot + (fit.boxEdgeTolerance || 4),
                                 enM.bottomComp));
                }
                if (containerBottom !== null) {
                    maxBottom = containerBottom;
                }
                // same floor vertically: never tighter than EN's own ink
                if (enM && maxBottom < enM.bottomComp + (fit.boxEdgeTolerance || 4)) {
                    maxBottom = enM.bottomComp + (fit.boxEdgeTolerance || 4);
                    fitRec.actions.push("inkClampBottom");
                }
                if (containerBottom !== null) {
                    fitRec.containerBottom = Math.round(containerBottom);
                    fitRec.slackBelowEn = Math.round(containerBottom - enM.bottomComp);
                }

                // forced proactive box width (per-layer override)
                if (isBox && fit.boxWidthFactor) {
                    // never below the original width: when the EN text already
                    // sits past maxRight the headroom term goes negative, and a
                    // negative boxTextSize throws (killing the whole fit pass)
                    var fw = Math.max(origBox[0],
                                      Math.min(origBox[0] * fit.boxWidthFactor,
                                               origBox[0] + widenHeadroom()));
                    var tdF = stProp.value;
                    var posF = tdF.boxTextPos;
                    tdF.boxTextSize = [fw, tdF.boxTextSize[1]];
                    if (isCenter) tdF.boxTextPos = [posF[0] - (fw - origBox[0]) / 2, posF[1]];
                    stProp.setValue(tdF);
                    origBox[0] = fw;
                    fitRec.actions.push("forceWidth:" + Math.round(fw));
                }

                // open box tall so nothing clips while we work
                if (isBox) {
                    var tdT = stProp.value;
                    tdT.boxTextSize = [tdT.boxTextSize[0], comp.height * 1.5];
                    stProp.setValue(tdT);
                }

                var scale = 1;

                // longest-word handling for boxes
                if (isBox) {
                    var w0 = longestWord(newText2);
                    var est = w0.length * maxRunSize * 0.62;
                    if (est > origBox[0] * 0.85) {
                        var realW = measureWordWidth(stProp, layer, comp, w0, mainStyle, job.fontMap || {});
                        // restore full text + runs
                        var tdR = stProp.value;
                        tdR.text = newText2;
                        if (origBox) tdR.boxTextSize = [origBox[0], comp.height * 1.5];
                        stProp.setValue(tdR);
                        var tdR2 = stProp.value;
                        applyRuns(tdR2, runs, job.fontMap || {}, newText2.length, 1);
                        stProp.setValue(tdR2);
                        if (realW > origBox[0] - 8) {
                            if (isCenter) {
                                scale = Math.max(minScale, (origBox[0] - 8) / realW);
                                setTextAndRuns(stProp, null, newText2, runs, job.fontMap || {}, scale);
                                fitRec.actions.push("wordScale:" + Math.round(scale * 100) + "%");
                            } else {
                                var needW = Math.min(realW + 14, origBox[0] * (fit.maxWidthFactor || 1.3),
                                                     origBox[0] + widenHeadroom());
                                if (needW > origBox[0]) {
                                    var tdW = stProp.value;
                                    tdW.boxTextSize = [needW, tdW.boxTextSize[1]];
                                    stProp.setValue(tdW);
                                    origBox[0] = needW;
                                    fitRec.actions.push("widenWord:" + Math.round(needW));
                                }
                                if (realW > origBox[0] - 8) {
                                    scale = Math.max(minScale, (origBox[0] - 8) / realW);
                                    setTextAndRuns(stProp, null, newText2, runs, job.fontMap || {}, scale);
                                    fitRec.actions.push("wordScale:" + Math.round(scale * 100) + "%");
                                }
                            }
                        }
                    }
                }

                var m = measure(layer, comp);

                // point text: re-break to EN-ish width, then scale
                if (!isBox) {
                    var enW = enMetrics[key] ? enMetrics[key].width : m.rect.width;
                    var limitW = fit.maxWidthPx ? fit.maxWidthPx
                                                : Math.max(enW * (fit.maxWidthFactor || 1.18), 80);
                    if (m.rect.width > limitW) {
                        var enLC = enMetrics[key] ? enMetrics[key].lineCount : 1;
                        var authored = newText2.indexOf("\r") >= 0;
                        if (authored) {
                            // preserve authored structure: scale first, split only at the floor
                            while (m.rect.width > limitW && scale > minScale) {
                                scale = Math.max(minScale, scale * 0.93);
                                setTextAndRuns(stProp, null, newText2, runs, job.fontMap || {}, scale);
                                m = measure(layer, comp);
                                fitRec.actions.push("pscale:" + Math.round(scale * 100) + "%");
                            }
                            var attempts = 0;
                            while (m.rect.width > limitW && attempts < 3) {
                                var lns = newText2.split("\r");
                                var idxL = 0;
                                for (var q = 1; q < lns.length; q++)
                                    if (lns[q].length > lns[idxL].length) idxL = q;
                                var segd = balancedLines(lns[idxL], 2);
                                if (segd.length < 2) break;
                                lns.splice(idxL, 1, segd[0], segd[1]);
                                var cand2 = lns.join("\r");
                                if (cand2.length !== newText2.length) break;
                                setTextAndRuns(stProp, null, cand2, runs, job.fontMap || {}, scale);
                                var mC = measure(layer, comp);
                                if (mC.rect.width < m.rect.width * 0.99) {
                                    newText2 = cand2; m = mC;
                                    fitRec.actions.push("splitline");
                                } else {
                                    setTextAndRuns(stProp, null, newText2, runs, job.fontMap || {}, scale);
                                    m = measure(layer, comp);
                                    break;
                                }
                                attempts++;
                            }
                        } else if (enLC > 1) {
                            var flat = newText2.replace(/\r/g, " ");
                            var bestText = newText2, bestW = m.rect.width;
                            for (var nl2 = enLC; nl2 <= enLC + 2 && bestW > limitW; nl2++) {
                                var lines = balancedLines(flat, nl2);
                                var rebuilt = lines.join("\r");
                                if (rebuilt.length !== newText2.length) continue;
                                setTextAndRuns(stProp, null, rebuilt, runs, job.fontMap || {}, scale);
                                var mTry = measure(layer, comp);
                                if (mTry.rect.width < bestW * 0.97) {
                                    bestText = rebuilt; bestW = mTry.rect.width;
                                    fitRec.actions.push("rebreak:" + nl2);
                                }
                            }
                            if (bestText !== newText2) {
                                setTextAndRuns(stProp, null, bestText, runs, job.fontMap || {}, scale);
                                newText2 = bestText;
                            }
                            m = measure(layer, comp);
                        }
                        while (m.rect.width > limitW && scale > minScale) {
                            scale = Math.max(minScale, scale * 0.93);
                            setTextAndRuns(stProp, null, newText2, runs, job.fontMap || {}, scale);
                            m = measure(layer, comp);
                            fitRec.actions.push("pscale:" + Math.round(scale * 100) + "%");
                        }
                    }
                }

                // box text: honour maxWidthPx / maxWidthFactor by scaling down.
                // A chip's box is often far wider than the pill art behind it
                // (1707px box vs a ~1100px pill), so the text neither wraps nor
                // trips the right-edge check - it just spills over the rounded
                // ends. Only the caller knows the real limit, hence opt-in.
                if (isBox && (fit.maxWidthPx || fit.maxWidthFactor)) {
                    var enWb = enMetrics[key] ? enMetrics[key].width : m.rect.width;
                    var limitB = fit.maxWidthPx ? fit.maxWidthPx : enWb * fit.maxWidthFactor;
                    var guardB = 0;
                    while (m.rect.width > limitB && scale > minScale && guardB < 12) {
                        scale = Math.max(minScale, scale * 0.95);
                        setTextAndRuns(stProp, null, newText2, runs, job.fontMap || {}, scale);
                        m = measure(layer, comp);
                        fitRec.actions.push("wscale:" + Math.round(scale * 100) + "%");
                        guardB++;
                    }
                    if (m.rect.width > limitB + 2) fitRec.actions.push("STILL-TOO-WIDE");
                }

                // ---- authored-line-break guard (box text) -----------------
                // AE wraps box text to the box width, so a translated line only
                // a few pixels too wide silently spills ONE WORD onto a line of
                // its own. That is what turned "Desarrolla habilidades
                // prácticas / en situaciones reales" into an orphaned
                // "prácticas", pushed the block past the bottom of its
                // container, and made a single paragraph read as two.
                //
                // Rendered height is the only observable, so measure the same
                // text in a box far too wide to wrap and compare: if the real
                // box is taller, it wrapped. Exact, and independent of leading
                // or font metrics.
                function authoredHeight() {
                    var t0 = stProp.value;
                    var w0 = t0.boxTextSize[0], h0 = t0.boxTextSize[1];
                    t0.boxTextSize = [comp.width * 4, h0];
                    stProp.setValue(t0);
                    var h = measure(layer, comp).rect.height;
                    var t1 = stProp.value;
                    t1.boxTextSize = [w0, h0];
                    stProp.setValue(t1);
                    return h;
                }
                function wrapsNow() {
                    if (!isBox) return false;
                    var aH = authoredHeight();
                    return measure(layer, comp).rect.height > aH * 1.02 + 1;
                }

                // ---- paragraph reflow -----------------------------------
                // Containment alone is not a fix. With widening now capped at
                // the card edge, a translation longer than EN wraps INSIDE the
                // translator's own hard line breaks and strands words: IT PTA_1
                // rendered "...Mantieni un livello / di / conoscenza..." with
                // "di" alone on a line. That is exactly the "not one paragraph"
                // defect Thomas reported on 2026-08-20, so trading the overflow
                // for it fixes nothing.
                //
                // Those authored breaks are LAYOUT, not meaning - they were
                // chosen for EN line widths. Drop the ones falling mid-sentence
                // and let AE wrap the paragraph itself, which is what fills the
                // lines evenly. Breaks after sentence punctuation are KEPT:
                // they separate real paragraphs and bullets, and merging those
                // would run two list items together.
                //
                // Guarded to body text only. "POTENZIARE / Visite congiunte"
                // and "VISITE AZIENDALI / CONGIUNTE" are headlines whose breaks
                // are designed, and reflowing them would be a regression - so
                // short text, all-caps text and anything under 3 authored lines
                // is left alone, on top of the box-text-only restriction.
                //
                // The swap is a 1:1 character substitution, so every style run
                // offset survives untouched; the length check enforces it.
                function reflowParagraphs(t) {
                    var parts = t.split("\r"), out = parts[0];
                    for (var ri = 1; ri < parts.length; ri++) {
                        var keep = /[.!?:;]\s*$/.test(parts[ri - 1]);
                        out += (keep ? "\r" : " ") + parts[ri];
                    }
                    return out.replace(/\x03/g, " ");
                }
                function reflowEligible(t) {
                    if (t.length < 60) return false;                 // headline
                    if (t.split("\r").length < 3) return false;      // headline
                    if (t === t.toUpperCase()) return false;         // headline
                    return true;
                }
                var didReflow = false;
                if (isBox && fit.reflowOnWrap !== false
                    && reflowEligible(newText2) && wrapsNow()) {
                    var reflowed = reflowParagraphs(newText2);
                    if (reflowed !== newText2 && reflowed.length === newText2.length) {
                        setTextAndRuns(stProp, null, reflowed, runs, job.fontMap || {}, scale);
                        var mRf = measure(layer, comp);
                        if (mRf.bottomComp <= maxBottom && mRf.rightComp <= maxRight) {
                            newText2 = reflowed; m = mRf; didReflow = true;
                            fitRec.actions.push("reflowParagraph");
                        } else {
                            // did not fit as one block - put it back and let the
                            // widen/shrink path below deal with it
                            setTextAndRuns(stProp, null, newText2, runs, job.fontMap || {}, scale);
                            m = measure(layer, comp);
                        }
                    }
                }

                // vertical + right-edge fit
                var guard = 0;
                while ((m.bottomComp > maxBottom || m.rightComp > maxRight) && scale > minScale && guard < 9) {
                    scale = Math.max(minScale, scale * 0.94);
                    guard++;
                    setTextAndRuns(stProp, null, newText2, runs, job.fontMap || {}, scale);
                    m = measure(layer, comp);
                    fitRec.actions.push("scale:" + Math.round(scale * 100) + "%");
                }

                // Largest-that-fits refinement. The loops above step by a fixed
                // 6%, so the first size that fits is routinely well BELOW the
                // largest size that would have fit (a block needing 3% less
                // gets 6% less). Bisect back upward between the last accepted
                // scale and the one step above it, keeping only sizes that
                // still clear maxBottom/maxRight. Purely a size *recovery*
                // pass: it can never end smaller than the loop left it, and
                // never larger than 1.
                if (scale < 1 && m.bottomComp <= maxBottom && m.rightComp <= maxRight) {
                    var loS = scale, hiS = Math.min(1, scale / 0.94);
                    for (var bi = 0; bi < 5; bi++) {
                        var midS = (loS + hiS) / 2;
                        setTextAndRuns(stProp, null, newText2, runs, job.fontMap || {}, midS);
                        var mMid = measure(layer, comp);
                        // growing must not re-introduce a wrap, or the text
                        // gains a few percent and loses a line break
                        if (mMid.bottomComp <= maxBottom && mMid.rightComp <= maxRight
                            && (didReflow || !wrapsNow())) loS = midS;
                        else hiS = midS;
                    }
                    // always re-apply: the probe above left the layer at midS
                    setTextAndRuns(stProp, null, newText2, runs, job.fontMap || {}, loS);
                    m = measure(layer, comp);
                    if (loS > scale + 0.002) fitRec.actions.push("regrow:" + Math.round(loS * 100) + "%");
                    scale = loS;
                }

                // ---- restore EN size when the line count matches ---------
                // Wolf, 2026-08-23, their single most repeated sizing note:
                // "Font size needs to increase as original version. ALWAYS do
                // this if the translation fits the same number of lines."
                // A block on no more lines than EN has no reason to be smaller
                // - a shrink there is the fitter being timid, not a fit. The
                // bisect above can only recover one 6% step, so ask for full
                // size outright and keep it only if it still clears the
                // container and does not wrap.
                function renderedLines() {
                    try {
                        var bl = stProp.value.baselineLocs;
                        return bl ? Math.round(bl.length / 4) : 0;
                    } catch (eRL) { return 0; }
                }
                if (scale < 0.999 && fit.restoreEnSize !== false
                    && enMetrics[key] && enMetrics[key].lineCount
                    && renderedLines() && renderedLines() <= enMetrics[key].lineCount) {
                    setTextAndRuns(stProp, null, newText2, runs, job.fontMap || {}, 1);
                    var mFull = measure(layer, comp);
                    // A SINGLE-line block is usually a chip, and a chip's box is
                    // routinely far wider than the pill art behind it - so
                    // maxRight never fires and restoring EN size pushed
                    // "GRADO DE VISCOSIDAD" straight out through the pill on ES
                    // Market Analyzer_3. The pill was drawn for the EN word, so
                    // EN's own ink width is the only bound we can see: never let
                    // a one-line block grow WIDER than EN. Wolf's preferred fix
                    // is to expand the pill instead; until the fitter can drive
                    // its keyframed width, refusing to overflow is the safe half.
                    var widthOK = true;
                    if (renderedLines() <= 1 && enM) {
                        widthOK = (mFull.rightComp
                                   <= enM.rightComp + (fit.chipGrowTolPx || 8));
                    }
                    if (widthOK && mFull.bottomComp <= maxBottom && mFull.rightComp <= maxRight
                        && (didReflow || !wrapsNow())
                        && renderedLines() <= enMetrics[key].lineCount) {
                        scale = 1; m = mFull;
                        fitRec.actions.push("enSizeRestored");
                    } else {
                        // put it back exactly as the fit left it
                        setTextAndRuns(stProp, null, newText2, runs, job.fontMap || {}, scale);
                        m = measure(layer, comp);
                    }
                }

                // If the block still occupies more lines than it was authored
                // with, repair it. Thomas's brief is explicit that shrinking is
                // the last resort, so give the box more WIDTH first (bounded by
                // the right margin and by lineWidenFactor) and only scale down
                // once there is no width left to give. Shrinking here can never
                // break the vertical fit above - it only makes the block
                // smaller - so this is safe to run last.
                if (isBox && !didReflow && fit.keepAuthoredLines !== false && wrapsNow()) {
                    fitRec.actions.push("wrapped");
                    // headroom is measured from the BOX edge, not the ink
                    // edge: a box already at the card boundary has none, even
                    // though its last line stops short of it.
                    var startW = stProp.value.boxTextSize[0];
                    var capW = Math.min(startW * (fit.lineWidenFactor || 1.35),
                                        startW + widenHeadroom());
                    var gW = 0;
                    while (wrapsNow() && gW < 12) {
                        var tW = stProp.value;
                        var nowW = tW.boxTextSize[0];
                        var nextW = Math.min(capW, nowW * 1.06);
                        if (nextW <= nowW + 1) break;
                        var pW = tW.boxTextPos;
                        tW.boxTextSize = [nextW, tW.boxTextSize[1]];
                        if (isCenter) tW.boxTextPos = [pW[0] - (nextW - nowW) / 2, pW[1]];
                        stProp.setValue(tW);
                        m = measure(layer, comp);
                        gW++;
                    }
                    if (gW) fitRec.actions.push("lineWiden:" + Math.round(stProp.value.boxTextSize[0]));
                    // Recovering the authored line count is worth a little
                    // size, not a lot. The block already fits vertically by
                    // this point, so an extra line is a cosmetic loss, whereas
                    // Thomas's brief puts "as large as possible" first. Shrink
                    // only as far as lineScaleFloor; if that still does not
                    // clear the wrap, put the size back and accept the line.
                    var preScale = scale, gS = 0;
                    var floorS = Math.max(minScale, fit.lineScaleFloor || 0.9);
                    while (wrapsNow() && scale > floorS && gS < 14) {
                        scale = Math.max(floorS, scale * 0.97);
                        setTextAndRuns(stProp, null, newText2, runs, job.fontMap || {}, scale);
                        m = measure(layer, comp);
                        gS++;
                    }
                    if (wrapsNow() && scale < preScale) {
                        scale = preScale;
                        setTextAndRuns(stProp, null, newText2, runs, job.fontMap || {}, scale);
                        m = measure(layer, comp);
                        fitRec.actions.push("wrapAccepted:" + Math.round(scale * 100) + "%");
                    } else if (gS) {
                        fitRec.actions.push("lineScale:" + Math.round(scale * 100) + "%");
                    }
                    if (wrapsNow() && scale >= preScale) fitRec.actions.push("STILL-WRAPS");
                }

                // Hard containment. Thomas's rule is absolute: text never
                // crosses the boundary of the box around it. minFontScale is a
                // taste floor, not a licence to overflow - so if the block is
                // still outside its container, keep shrinking past that floor,
                // down to hardMinScale, and record that it happened.
                var hg = 0, hardMin = fit.hardMinScale || 0.55;
                while ((m.bottomComp > maxBottom || m.rightComp > maxRight)
                       && scale > hardMin && hg < 12) {
                    scale = Math.max(hardMin, scale * 0.96);
                    setTextAndRuns(stProp, null, newText2, runs, job.fontMap || {}, scale);
                    m = measure(layer, comp);
                    hg++;
                }
                if (hg) fitRec.actions.push("contain:" + Math.round(scale * 100) + "%");

                // ---- match the EN vertical envelope ---------------------
                // Containment keeps text inside the card, but it does not keep
                // the PADDING right. A translation that takes one line more
                // than EN grows downward into the gap below, so the block ends
                // up closer to the bottom edge than the top - visible on IT
                // Co-Visits_5, where the 5th line crowds the box while EN's 4
                // sit comfortably. Thomas's brief ranks equal padding ABOVE
                // text size, so hold the block to the EN block's height and pay
                // for it in scale, down to matchEnHeightMinScale.
                //
                // This is deliberately a HEIGHT match, not a line-count match:
                // height is what the padding is actually made of, and it stays
                // meaningful after the paragraph reflow re-wraps the text.
                if (fit.matchEnHeight && enM) {
                    var enH = enM.rect.height;
                    var hTol = (fit.matchEnHeightTol !== undefined) ? fit.matchEnHeightTol : 0.06;
                    var hFloor = fit.matchEnHeightMinScale || 0.70;
                    var mg = 0;
                    while (m.rect.height > enH * (1 + hTol) && scale > hFloor && mg < 24) {
                        scale = Math.max(hFloor, scale * 0.97);
                        setTextAndRuns(stProp, null, newText2, runs, job.fontMap || {}, scale);
                        m = measure(layer, comp);
                        mg++;
                    }
                    if (mg) fitRec.actions.push("matchEnH:" + Math.round(scale * 100) + "%");
                    if (m.rect.height > enH * (1 + hTol)) fitRec.actions.push("TALLER-THAN-EN");
                }
                fitRec.scale = scale;
                fitRec.newBottom = m.bottomComp;
                fitRec.maxBottom = maxBottom;
                fitRec.newRight = Math.round(m.rightComp);
                fitRec.maxRight = Math.round(maxRight);
                fitRec.enRight = Math.round(enM.rightComp);

                // Re-center the (smaller) text block vertically in its EN
                // envelope, so the padding above and below is equal. Enabled
                // per-layer for CH/CONNECT, job-wide for WL ENABLE.
                //
                // A layer revealed by an alpha track matte must NOT be moved:
                // the reveal is geometry-tuned, and shifting the layer pushes
                // lines out of the revealed area, where they vanish from the
                // render (this is how a headline was lost on CONNECT). Skip
                // those layers rather than centring them.
                var hasMatte = false;
                try { hasMatte = (layer.hasTrackMatte === true); } catch (eTM) {}
                if (fit.recenterY && enM && hasMatte) fitRec.actions.push("recenterY-skipped:trackMatte");
                if (fit.recenterY && enM && !hasMatte) {
                    // Match the EN block's CENTRE, in both directions. This
                    // used to shift down only, which handled a block that came
                    // out shorter than EN but did nothing for one that came out
                    // taller - and a taller block is anchored at its top, so it
                    // grows entirely downward and the padding goes lopsided.
                    // Moving up is capped, and matte-revealed layers are still
                    // skipped above: shifting those breaks the reveal geometry
                    // and lines vanish from the render.
                    var dyC = ((enM.topComp + enM.bottomComp) - (m.topComp + m.bottomComp)) / 2;
                    // Fix 6: if this text has a bullet icon beside it, the icon
                    // is the thing the reader sees it aligned against, so centre
                    // on the ICON rather than on the EN block. The icon gives an
                    // exact target, so no maxUpShift guesswork is needed - but
                    // keep the cap as a sanity bound against a mis-detected icon.
                    if (fit.iconCenter !== false) {
                        var icy = null;
                        try { icy = findIconCenterY(layer, comp, m); } catch (eIc) {}
                        if (icy !== null) {
                            dyC = icy - (m.topComp + m.bottomComp) / 2;
                            fitRec.actions.push("iconCenter");
                        }
                    }
                    if (dyC < 0) dyC = Math.max(dyC, -(fit.maxUpShift || 70));
                    if (Math.abs(dyC) > 4) {
                        try {
                            var posPr = layer.property("ADBE Transform Group").property("ADBE Position");
                            if (!posPr.dimensionsSeparated && posPr.numKeys === 0) {
                                var pvC = posPr.value;
                                posPr.setValue(pvC.length > 2 ? [pvC[0], pvC[1] + dyC, pvC[2]] : [pvC[0], pvC[1] + dyC]);
                                fitRec.actions.push("recenterY:" + Math.round(dyC));
                                m = measure(layer, comp);
                            }
                        } catch (eRc) {}
                    }
                }

                // settle box height
                if (isBox) {
                    var td7 = stProp.value;
                    var needH = Math.max(origBox[1], m.rect.height + 30);
                    td7.boxTextSize = [td7.boxTextSize[0], needH];
                    stProp.setValue(td7);
                }
                // ---- pill / chip: hold the text inside the shape behind it
                // Chips are one line of text sitting on shape art drawn around
                // the ENGLISH word. Their text BOX is far wider than the visible
                // pill, so maxRight never fires and every widening step above
                // pushes the translation out through the rounded caps. Wolf
                // reported it three times ("Cyan shape must expand to ensure it
                // fits the full sentence") and Thomas as SCHMIERFETT boxed in.
                //
                // Detect the pill instead of guessing: a one-line text layer
                // whose EN ink is ENCLOSED by an enabled shape layer in the same
                // comp, and where that shape is not enormously larger than the
                // text (or we would match a full-screen background). Bound the
                // text by the shape's edge minus the padding EN itself leaves.
                //
                // An earlier attempt applied "never wider than EN" to EVERY
                // one-line layer. That shrank 27 layers and pushed 15 to the
                // hardMinScale floor - collateral damage on ordinary short text
                // that has no pill at all. Detect, do not assume.
                if (fit.chipContain !== false && enM && renderedLines() === 1) {
                    var pill = null;
                    try {
                        for (var pi = 1; pi <= comp.numLayers; pi++) {
                            var cand = comp.layer(pi);
                            if (cand === layer || !cand.enabled) continue;
                            if (!(cand instanceof ShapeLayer)) continue;
                            var pm = measure(cand, comp);
                            if (pm.rect.width <= 0 || pm.rect.height <= 0) continue;
                            var enc = (pm.leftComp <= enM.leftComp + 2
                                       && pm.rightComp >= enM.rightComp - 2
                                       && pm.topComp <= enM.topComp + 2
                                       && pm.bottomComp >= enM.bottomComp - 2);
                            if (!enc) continue;
                            var enW = Math.max(1, enM.rightComp - enM.leftComp);
                            if ((pm.rightComp - pm.leftComp) > enW * 2.2) continue;
                            if (pill === null || (pm.rightComp - pm.leftComp)
                                               < (pill.rightComp - pill.leftComp)) pill = pm;
                        }
                    } catch (ePl) { pill = null; }
                    if (pill) {
                        // the padding the designer left around the EN word
                        var padR = pill.rightComp - enM.rightComp;
                        var padL = enM.leftComp - pill.leftComp;
                        var pad = Math.max(0, Math.min(padR, padL));
                        var limR = pill.rightComp - pad;
                        fitRec.pillRight = Math.round(pill.rightComp);
                        fitRec.pillPad = Math.round(pad);
                        var pg = 0;
                        while (m.rightComp > limR
                               && scale > (fit.hardMinScale || 0.55) && pg < 14) {
                            scale = Math.max(fit.hardMinScale || 0.55, scale * 0.97);
                            setTextAndRuns(stProp, null, newText2, runs, job.fontMap || {}, scale);
                            m = measure(layer, comp);
                            pg++;
                        }
                        if (pg) fitRec.actions.push("chipContain:" + Math.round(scale * 100) + "%");
                        // the record was written before this pass ran, so refresh
                        // it - otherwise check_containment.py audits stale numbers
                        fitRec.scale = scale;
                        fitRec.newRight = Math.round(m.rightComp);
                        fitRec.newBottom = m.bottomComp;
                    }
                }

                if (m.bottomComp > maxBottom + 2 || m.rightComp > maxRight + 2) fitRec.actions.push("STILL-OVERFLOWS");

                // slide-in guard: text must start fully off-screen despite wider translations
                try {
                    var anims2 = layer.property("ADBE Text Properties").property("ADBE Text Animators");
                    for (var ag = 1; ag <= anims2.numProperties; ag++) {
                        var posP = anims2.property(ag).property("ADBE Text Animator Properties")
                                                      .property("ADBE Text Position 3D");
                        if (posP) {
                            // a negative selector offset leaves the last visual line only
                            // partially selected at t=0 -> it gets a FRACTION of the slide
                            // offset; deepen by that factor so its tail stays off-screen
                            var offPct = 0;
                            try {
                                offPct = anims2.property(ag).property("ADBE Text Selectors")
                                               .property(1).property("ADBE Text Percent Offset").value;
                            } catch (eOP) {}
                            var nVis = 1;
                            try { nVis = stProp.value.composedLineCount || 1; } catch (eCL) {
                                nVis = newText2.split("\r").length;
                            }
                            var covFactor = 1;
                            if (offPct < 0) covFactor = Math.max(0.35, 1 + (offPct / 100) * nVis);
                            var need = -((m.rightComp + 150) / covFactor);
                            if (posP.numKeys === 0) {
                                var pv = posP.value;
                                if (pv[0] < -300 && pv[0] > need) {
                                    posP.setValue(pv.length > 2 ? [need, pv[1], pv[2]] : [need, pv[1]]);
                                    fitRec.actions.push("slideGuard:" + Math.round(need));
                                }
                            } else {
                                for (var kk = 1; kk <= posP.numKeys; kk++) {
                                    var kvp = posP.keyValue(kk);
                                    if (kvp[0] < -300 && kvp[0] > need) {
                                        posP.setValueAtKey(kk, kvp.length > 2 ? [need, kvp[1], kvp[2]] : [need, kvp[1]]);
                                        fitRec.actions.push("slideGuardK" + kk + ":" + Math.round(need));
                                    }
                                }
                            }
                        }
                    }
                } catch (eSG) {}

                // banner auto-grow v4: widen the parallelogram's parametric rect so every
                // text line clears its slanted right edge, capped at the background diagonal
                if (edits[0].bannerFit) {
                    try {
                        var bf = edits[0].bannerFit;
                        var padX = bf.padX || 40;
                        var cap = bf.maxRightPx || (comp.width - 60);
                        var bLyr = comp.layer(bf.bannerLayer);
                        // edge model: red right edge x at comp y (calibrated once per comp)
                        var eRefX = bf.edgeRefX, eRefY = bf.edgeRefY, eSlope = bf.edgeSlope || 0;
                        function edgeAt(y) { return eRefX - eSlope * (y - eRefY); }

                        function lineOverflow() {
                            var worst = -9999;
                            try {
                                var bls = stProp.value.baselineLocs;
                                for (var b = 0; b + 3 < bls.length; b += 4) {
                                    var pR = layer.sourcePointToComp([bls[b + 2], bls[b + 3]]);
                                    var ov = (pR[0] + padX) - edgeAt(pR[1]);
                                    if (ov > worst) worst = ov;
                                }
                            } catch (eBl) {
                                worst = (m.rightComp + padX) - edgeAt(m.bottomComp);
                            }
                            return worst;
                        }

                        // top of the red (highest y where text could sit) governs the cap
                        var capD = Math.max(0, cap - edgeAt(bf.edgeTopY || (eRefY - 120)));
                        var D = lineOverflow();
                        var bGuard = 0;
                        while (D > capD && scale > minScale && bGuard < 10) {
                            scale = Math.max(minScale, scale * 0.94);
                            bGuard++;
                            setTextAndRuns(stProp, null, newText2, runs, job.fontMap || {}, scale);
                            m = measure(layer, comp);
                            D = lineOverflow();
                            fitRec.actions.push("bscale:" + Math.round(scale * 100) + "%");
                        }
                        var grp = bLyr.property("ADBE Root Vectors Group").property(bf.rectGroup || "Rectangle 1");
                        var gsclV = grp.property("ADBE Vector Transform Group").property("ADBE Vector Scale").value;
                        var lsclV = bLyr.property("ADBE Transform Group").property("ADBE Scale").value;
                        var xf2 = (gsclV[0] / 100) * (lsclV[0] / 100);
                        var yf2 = (gsclV[1] / 100) * (lsclV[1] / 100);
                        var rectP2 = grp.property("ADBE Vectors Group").property("ADBE Vector Shape - Rect");
                        var szP2 = rectP2.property("ADBE Vector Rect Size");
                        var poP2 = rectP2.property("ADBE Vector Rect Position");
                        if (D > 2) {
                            var dLocal = D / (xf2 || 1);
                            var sz2 = szP2.value;
                            szP2.setValue([sz2[0] + dLocal, sz2[1]]);
                            var po2 = poP2.value;
                            poP2.setValue([po2[0] + dLocal / 2, po2[1]]);
                            fitRec.actions.push("bannerWiden:" + Math.round(D));
                        }
                        // vertical: grow the rect to wrap the text with padY, then center text
                        var padY2 = bf.padY || 28;
                        var bRv = bLyr.sourceRectAtTime(comp.time, false);
                        var vTop = bLyr.sourcePointToComp([bRv.left, bRv.top])[1];
                        var vBot = bLyr.sourcePointToComp([bRv.left, bRv.top + bRv.height])[1];
                        var bHv = vBot - vTop;
                        var textHv = m.bottomComp - m.topComp;
                        var needHv = textHv + 2 * padY2;
                        if (needHv > bHv + 2) {
                            var dLocY = (needHv - bHv) / (yf2 || 1);
                            var szv = szP2.value;
                            szP2.setValue([szv[0], szv[1] + dLocY]);
                            var pov = poP2.value;
                            poP2.setValue([pov[0], pov[1] + dLocY / 2]);
                            fitRec.actions.push("bannerTall:" + Math.round(needHv - bHv));
                            bRv = bLyr.sourceRectAtTime(comp.time, false);
                            vTop = bLyr.sourcePointToComp([bRv.left, bRv.top])[1];
                            vBot = bLyr.sourcePointToComp([bRv.left, bRv.top + bRv.height])[1];
                        }
                        var vMid = (vTop + vBot) / 2;
                        var tMidv = (m.topComp + m.bottomComp) / 2;
                        if (Math.abs(vMid - tMidv) > 4) {
                            shiftLayerY(layer, vMid - tMidv);
                            fitRec.actions.push("bannerCenter:" + Math.round(vMid - tMidv));
                            m = measure(layer, comp);
                        }
                    } catch (eBf) {
                        report.errors.push("bannerFit failed " + comp.name + ": " + eBf.toString());
                    }
                }

                // chip auto-fit: resize the chip rectangle to the translated word width
                if (edits[0].chipFit && enMetrics[key] && enMetrics[key].firstLineW) {
                    try {
                        var esFLW = null;
                        var blE = stProp.value.baselineLocs;
                        if (blE && blE.length >= 4) esFLW = Math.abs(blE[2] - blE[0]);
                        if (esFLW !== null) {
                            var deltaComp = esFLW - enMetrics[key].firstLineW;
                            var chipLayer = comp.layer(edits[0].chipFit.chipLayer);
                            var grp = chipLayer.property("ADBE Root Vectors Group").property("Rectangle 1");
                            var xf = grp.property("ADBE Vector Transform Group");
                            var sclX = xf.property("ADBE Vector Scale").value[0] / 100;
                            var rectP = grp.property("ADBE Vectors Group").property("ADBE Vector Shape - Rect");
                            var szP = rectP.property("ADBE Vector Rect Size");
                            var poP = rectP.property("ADBE Vector Rect Position");
                            // minimal-resize brief (Thomas 2026-08-25): grow
                            // only when the translation is wider; never shrink
                            // a pill unless the override explicitly allows it
                            if (!edits[0].chipFit.allowShrink && deltaComp < 0) deltaComp = 0;
                            var dLocal = deltaComp / (sclX || 1);
                            bumpXY(szP, dLocal, 0);
                            bumpXY(poP, dLocal / 2, 0);
                            // move the rule's left vertex along with the chip edge
                            try {
                                var lineGrp = chipLayer.property("ADBE Root Vectors Group").property("Line");
                                var lineSclX = lineGrp.property("ADBE Vector Transform Group")
                                                      .property("ADBE Vector Scale").value[0] / 100;
                                var pathP = lineGrp.property("ADBE Vectors Group")
                                                   .property("ADBE Vector Shape - Group")
                                                   .property("ADBE Vector Shape");
                                var shp = pathP.value;
                                var vs = shp.vertices;
                                if (vs.length === 2) {
                                    var li3 = (vs[0][0] <= vs[1][0]) ? 0 : 1;
                                    vs[li3] = [vs[li3][0] + deltaComp / (lineSclX || 1), vs[li3][1]];
                                    shp.vertices = vs;
                                    pathP.setValue(shp);
                                }
                            } catch (eLn) {}
                            fitRec.actions.push("chipFit:" + Math.round(deltaComp));
                        }
                    } catch (eCh) {
                        report.errors.push("chipFit failed " + comp.name + ": " + eCh.toString());
                    }
                }

                // a fit.group makes this layer share one uniform size with its
                // siblings (bullet lists: mixed per-layer scales read as a bug)
                if (fit.group) {
                    if (!groups[fit.group]) groups[fit.group] = [];
                    groups[fit.group].push({
                        stProp: stProp, layer: layer, comp: comp, text: newText2,
                        runs: runs, scale: scale, isBox: isBox, origBox: origBox,
                        maxBottom: maxBottom, maxRight: maxRight, rec: fitRec,
                        enTop: enM ? enM.topComp : null,
                        enBottom: enM ? enM.bottomComp : null,
                        hasMatte: hasMatte, recenterY: !!fit.recenterY,
                        maxUpShift: fit.maxUpShift || 70
                    });
                }

                report.fit.push(fitRec);
            } catch (eFit) {
                report.errors.push("fit failed " + comp.name + " L" + edits[0].layerIndex + ": " + eFit.toString());
            }
        }

        // ---------- uniform group sizing ----------
        // Each layer was fitted on its own, so one long paragraph ends up
        // visibly smaller than its neighbours. Pull every member of a group
        // down to the group's smallest scale.
        for (var gname in groups) {
            if (!groups.hasOwnProperty(gname)) continue;
            try {
                var mem = groups[gname], gMin = 1;
                for (var gi = 0; gi < mem.length; gi++) if (mem[gi].scale < gMin) gMin = mem[gi].scale;
                if (gMin >= 0.999) { report.groups.push({ group: gname, scale: 1, members: mem.length }); continue; }
                for (var gj = 0; gj < mem.length; gj++) {
                    var M = mem[gj];
                    if (M.scale <= gMin + 0.001) continue;
                    setTextAndRuns(M.stProp, null, M.text, M.runs, job.fontMap || {}, gMin);
                    var gm = measure(M.layer, M.comp);
                    if (M.isBox) {
                        var tdG = M.stProp.value;
                        tdG.boxTextSize = [tdG.boxTextSize[0], Math.max(M.origBox[1], gm.rect.height + 30)];
                        M.stProp.setValue(tdG);
                    }
                    M.rec.actions.push("groupScale:" + Math.round(gMin * 100) + "%");
                    M.rec.scale = gMin;

                    // Uniform sizing happens AFTER the per-layer vertical
                    // centring, so a member shrunk to the group size is no
                    // longer centred - it keeps its top and leaves the extra
                    // space at the bottom. Re-centre on the EN envelope here,
                    // or the group pass quietly undoes the padding fix for
                    // every list it touches.
                    if (M.recenterY && !M.hasMatte && M.enTop !== null) {
                        var dyG = ((M.enTop + M.enBottom) - (gm.topComp + gm.bottomComp)) / 2;
                        // Fix 6 again: the group pass has to centre on the same
                        // target as the per-layer pass, or it silently drags the
                        // text back off its icon - which is the failure mode this
                        // block was written to prevent in the first place.
                        if (M.iconCenter !== false) {
                            var icyG = null;
                            try { icyG = findIconCenterY(M.layer, M.comp, gm); } catch (eIg) {}
                            if (icyG !== null) {
                                dyG = icyG - (gm.topComp + gm.bottomComp) / 2;
                                M.rec.actions.push("iconCenter:group");
                            }
                        }
                        if (dyG < 0) dyG = Math.max(dyG, -M.maxUpShift);
                        if (Math.abs(dyG) > 4) {
                            try {
                                var pG = M.layer.property("ADBE Transform Group").property("ADBE Position");
                                if (!pG.dimensionsSeparated && pG.numKeys === 0) {
                                    var pvG = pG.value;
                                    pG.setValue(pvG.length > 2 ? [pvG[0], pvG[1] + dyG, pvG[2]]
                                                               : [pvG[0], pvG[1] + dyG]);
                                    M.rec.actions.push("groupRecenter:" + Math.round(dyG));
                                    gm = measure(M.layer, M.comp);
                                }
                            } catch (eGc) {}
                        }
                    }
                    M.rec.newBottom = gm.bottomComp;
                    M.rec.newRight = Math.round(gm.rightComp);
                    M.rec.group = gname;
                }
                report.groups.push({ group: gname, scale: gMin, members: mem.length });
            } catch (eGr) {
                report.errors.push("group " + gname + " failed: " + eGr.toString());
            }
        }

        // ---------- layer enable/disable ----------
        for (var en2 = 0; en2 < (job.enables || []).length; en2++) {
            try {
                var ecfg = job.enables[en2];
                var ecomp = app.project.itemByID(ecfg.compId);
                if (ecomp && !(ecomp instanceof CompItem)) ecomp = null;
                if (!ecomp) { report.errors.push("enable: comp not found " + ecfg.compId); continue; }
                var elyr = ecomp.layer(ecfg.layerIndex);
                if (!elyr) { report.errors.push("enable: layer not found " + ecfg.compId + " L" + ecfg.layerIndex); continue; }
                elyr.enabled = ecfg.enabled;
                report.enables.push({ comp: ecomp.name, layer: ecfg.layerIndex,
                                      name: elyr.name, enabled: ecfg.enabled });
            } catch (eEn) {
                report.errors.push("enable failed: " + eEn.toString());
            }
        }

        // ---------- pill growth (_pill: cycling word chips) ----------
        // A pill's rect width is KEYFRAMED to the EN words (one width segment
        // per word; the words are separate text layers shown in sequence).
        // For each size key: find the configured word layer visible at that
        // key's time, compare its translated ink width (post-fit) with the EN
        // ink width captured pre-edit, and grow that key by the difference.
        // Never shrink — Thomas 2026-08-25: resize allowed, but minimal.
        for (var pq = 0; pq < (job.pills || []).length; pq++) {
            try {
                var pcfg = job.pills[pq];
                var pcomp = app.project.itemByID(pcfg.compId);
                if (!pcomp || !(pcomp instanceof CompItem)) { report.errors.push("pill: comp not found " + pcfg.compId); continue; }
                var plyr = pcomp.layer(pcfg.layerIndex);
                var pgrp = plyr.property("ADBE Root Vectors Group").property(pcfg.group || "Rectangle 1");
                var psclV = pgrp.property("ADBE Vector Transform Group").property("ADBE Vector Scale").value[0] / 100;
                var plsclV = 1;
                try { plsclV = plyr.property("ADBE Transform Group").property("ADBE Scale").value[0] / 100; } catch (ePs) {}
                var pxf = (psclV || 1) * (plsclV || 1);
                var prect = pgrp.property("ADBE Vectors Group").property("ADBE Vector Shape - Rect");
                var pszP = prect.property("ADBE Vector Rect Size");
                var deltas = {};
                for (var pw = 0; pw < pcfg.textLayers.length; pw++) {
                    var ti = pcfg.textLayers[pw];
                    var tl = pcomp.layer(ti);
                    if (!tl) { deltas[ti] = 0; continue; }
                    var em = enMetrics[pcomp.id + "|" + ti];
                    if (!em || em.leftComp === undefined) { deltas[ti] = 0; continue; }
                    var mm = measure(tl, pcomp);
                    var dd = (mm.rightComp - mm.leftComp) - (em.rightComp - em.leftComp);
                    deltas[ti] = dd > 0 ? dd : 0;
                }
                var bumped = 0;
                if (pszP.numKeys > 0) {
                    var bumpApplied = {}; // key index -> comp px already added
                    for (var pk = 1; pk <= pszP.numKeys; pk++) {
                        var tKp = pszP.keyTime(pk);
                        // A hold-end key (same value as the previous key) sitting
                        // EXACTLY on a word boundary belongs to the word that is
                        // ENDING - matching at tKp assigned RT_2's key3 to the
                        // next word and the pill animated back to EN width
                        // during the word it was holding for.
                        var tLook = tKp;
                        if (pk > 1) {
                            try {
                                if (Math.abs(pszP.keyValue(pk - 1)[0] - pszP.keyValue(pk)[0]) < 0.5) tLook = tKp - 0.01;
                            } catch (eHE) {}
                        }
                        var best = null;
                        for (var pw2 = 0; pw2 < pcfg.textLayers.length; pw2++) {
                            var tl2 = pcomp.layer(pcfg.textLayers[pw2]);
                            if (!tl2) continue;
                            if (tl2.inPoint <= tLook + 0.03 && tLook < tl2.outPoint) { best = pcfg.textLayers[pw2]; break; }
                        }
                        if (best === null) continue;
                        var dpx = deltas[best] || 0;
                        if (dpx < 1) continue;
                        var kvp = pszP.keyValue(pk);
                        pszP.setValueAtKey(pk, [kvp[0] + dpx / pxf, kvp[1]]);
                        bumpApplied[pk] = dpx;
                        bumped++;
                    }
                    // Coverage pass: a word whose window contains NO key inherits the
                    // width of the last key before it (e.g. the final word of a
                    // sequence). Grow that key too, by whatever the per-key pass has
                    // not already added, or the word's pill never widens.
                    for (var pw3 = 0; pw3 < pcfg.textLayers.length; pw3++) {
                        var ti3 = pcfg.textLayers[pw3];
                        var d3 = deltas[ti3] || 0;
                        if (d3 < 1) continue;
                        var tl3 = pcomp.layer(ti3);
                        if (!tl3) continue;
                        var hasKey = false, lastBefore = 0;
                        for (var pk3 = 1; pk3 <= pszP.numKeys; pk3++) {
                            var tK3 = pszP.keyTime(pk3);
                            if (tl3.inPoint <= tK3 + 0.03 && tK3 < tl3.outPoint) { hasKey = true; break; }
                            if (tK3 <= tl3.inPoint + 0.03) lastBefore = pk3;
                        }
                        if (hasKey || lastBefore === 0) continue;
                        var extra = d3 - (bumpApplied[lastBefore] || 0);
                        if (extra < 1) continue;
                        var kvc = pszP.keyValue(lastBefore);
                        pszP.setValueAtKey(lastBefore, [kvc[0] + extra / pxf, kvc[1]]);
                        bumpApplied[lastBefore] = (bumpApplied[lastBefore] || 0) + extra;
                        bumped++;
                    }
                } else {
                    var dmax = 0;
                    for (var dk in deltas) { if (deltas.hasOwnProperty(dk) && deltas[dk] > dmax) dmax = deltas[dk]; }
                    if (dmax >= 1) { bumpXY(pszP, dmax / pxf, 0); bumped = 1; }
                }
                // authored per-language height bumps (local units), e.g. DE's
                // two-line "Fahrzeug-Identifikationsnummer" needs a taller pill
                if (pcfg.keyHeightBumps) {
                    for (var hk in pcfg.keyHeightBumps) {
                        if (!pcfg.keyHeightBumps.hasOwnProperty(hk) || hk.charAt(0) === "_") continue;
                        var hki = parseInt(hk, 10);
                        if (hki >= 1 && hki <= pszP.numKeys) {
                            var hkv = pszP.keyValue(hki);
                            pszP.setValueAtKey(hki, [hkv[0], hkv[1] + pcfg.keyHeightBumps[hk]]);
                        }
                    }
                }
                report.pills = report.pills || [];
                report.pills.push({ comp: pcomp.name, layer: pcfg.layerIndex, bumpedKeys: bumped, deltas: deltas });
            } catch (ePq) {
                report.errors.push("pill failed: " + ePq.toString());
            }
        }

        // ---------- expression rewrites (_expr: counter number formats) ----------
        // The animated counters build "246,569,122" inside their Source Text
        // expression, so locale separators can only be changed by rewriting
        // the EXPRESSION. cfg.sub = [[find, replace], ...] plain-string pairs.
        for (var xq = 0; xq < (job.exprs || []).length; xq++) {
            try {
                var xcfg = job.exprs[xq];
                var xcomp = app.project.itemByID(xcfg.compId);
                if (!xcomp || !(xcomp instanceof CompItem)) { report.errors.push("expr: comp not found " + xcfg.compId); continue; }
                var xlyr = xcomp.layer(xcfg.layerIndex);
                var xProp = xlyr.property("Source Text");
                var xSrc = xProp.expression;
                var xOld = xSrc;
                for (var xs = 0; xs < xcfg.sub.length; xs++) {
                    xSrc = xSrc.split(xcfg.sub[xs][0]).join(xcfg.sub[xs][1]);
                }
                if (xSrc === xOld) {
                    report.errors.push("exprSub NO-OP (no find matched) " + xcomp.name + " L" + xcfg.layerIndex);
                } else {
                    xProp.expression = xSrc;
                    report.exprs = report.exprs || [];
                    report.exprs.push({ comp: xcomp.name, layer: xcfg.layerIndex, subs: xcfg.sub.length });
                }
            } catch (eXp) {
                report.errors.push("exprSub failed: " + eXp.toString());
            }
        }

        // ---------- position bumps (_pos) ----------
        // Layers moved per language: the RA_2/RA_3 counters shift right past a
        // longer translated label. Their track matte is the STATIC card (a clip
        // region shared by the whole row), so moving inside it is safe - this is
        // NOT a licence to move reveal-matted text layers.
        for (var qq = 0; qq < (job.positions || []).length; qq++) {
            try {
                var qcfg = job.positions[qq];
                var qcomp = app.project.itemByID(qcfg.compId);
                if (!qcomp || !(qcomp instanceof CompItem)) { report.errors.push("pos: comp not found " + qcfg.compId); continue; }
                var qlyr = qcomp.layer(qcfg.layerIndex);
                var qP = qlyr.property("ADBE Transform Group").property("ADBE Position");
                if (qP.expressionEnabled) { report.errors.push("pos: expression-driven position " + qcomp.name + " L" + qcfg.layerIndex); continue; }
                var qdx = qcfg.dx || 0, qdy = qcfg.dy || 0;
                if (qP.numKeys > 0) {
                    for (var qk2 = 1; qk2 <= qP.numKeys; qk2++) {
                        var qkv = qP.keyValue(qk2);
                        qP.setValueAtKey(qk2, qkv.length > 2 ? [qkv[0] + qdx, qkv[1] + qdy, qkv[2]] : [qkv[0] + qdx, qkv[1] + qdy]);
                    }
                } else {
                    var qpv = qP.value;
                    qP.setValue(qpv.length > 2 ? [qpv[0] + qdx, qpv[1] + qdy, qpv[2]] : [qpv[0] + qdx, qpv[1] + qdy]);
                }
                report.positions = report.positions || [];
                report.positions.push({ comp: qcomp.name, layer: qcfg.layerIndex, dx: qdx, dy: qdy });
            } catch (eQp) {
                report.errors.push("pos failed: " + eQp.toString());
            }
        }

        // ---------- explicit shape-rect fixes (_shape) ----------
        // e.g. "the cyan blue block should be equal width as the ones below":
        // set an absolute rect width in COMP px (setWidthPx) or add a delta
        // (addWidthPx) on a shape layer, static or keyframed. anchor "left"
        // keeps the left edge put; default grows symmetrically.
        for (var sh = 0; sh < (job.shapes || []).length; sh++) {
            try {
                var scfg = job.shapes[sh];
                var scomp = app.project.itemByID(scfg.compId);
                if (!scomp || !(scomp instanceof CompItem)) { report.errors.push("shape: comp not found " + scfg.compId); continue; }
                var slyr = scomp.layer(scfg.layerIndex);
                // equalizeBars: N sibling stroked-line "bars" (2-vertex paths,
                // right-anchored) set to the width of the WIDEST one — "the
                // cyan blue block should be equal width as the ones below".
                if (scfg.equalizeBars && scfg.equalizeBars.length) {
                    var root2 = slyr.property("ADBE Root Vectors Group");
                    var bPaths = [], bWidths = [];
                    for (var eb = 0; eb < scfg.equalizeBars.length; eb++) {
                        var pgE = root2.property(scfg.equalizeBars[eb])
                                       .property("ADBE Vectors Group")
                                       .property("Path 1").property("ADBE Vector Shape");
                        var svE = pgE.value;
                        bPaths.push(pgE);
                        bWidths.push(Math.abs(svE.vertices[0][0] - svE.vertices[1][0]));
                    }
                    var bTarget = Math.max.apply(null, bWidths);
                    var bChanged = 0;
                    for (var eb2 = 0; eb2 < bPaths.length; eb2++) {
                        if (Math.abs(bWidths[eb2] - bTarget) < 0.5) continue;
                        var sv2 = bPaths[eb2].value;
                        var vts = sv2.vertices;
                        var liB = (vts[0][0] < vts[1][0]) ? 0 : 1;
                        var riB = 1 - liB;
                        vts[liB] = [vts[riB][0] - bTarget, vts[liB][1]];
                        sv2.vertices = vts;
                        bPaths[eb2].setValue(sv2);
                        bChanged++;
                    }
                    report.shapes = report.shapes || [];
                    report.shapes.push({ comp: scomp.name, layer: scfg.layerIndex,
                                         equalized: bChanged, target: Math.round(bTarget) });
                    continue;
                }
                var sgrp = slyr.property("ADBE Root Vectors Group").property(scfg.group || "Rectangle 1");
                var sscl = sgrp.property("ADBE Vector Transform Group").property("ADBE Vector Scale").value[0] / 100;
                var lscl2 = 1;
                try { lscl2 = slyr.property("ADBE Transform Group").property("ADBE Scale").value[0] / 100; } catch (eLs) {}
                var xfAll = (sscl || 1) * (lscl2 || 1);
                var srect = sgrp.property("ADBE Vectors Group").property("ADBE Vector Shape - Rect");
                var sszP = srect.property("ADBE Vector Rect Size");
                var spoP = srect.property("ADBE Vector Rect Position");
                var curW = (sszP.numKeys > 0) ? sszP.keyValue(sszP.numKeys)[0] : sszP.value[0];
                var dW = (scfg.setWidthPx !== undefined && scfg.setWidthPx !== null)
                    ? (scfg.setWidthPx / xfAll - curW)
                    : ((scfg.addWidthPx || 0) / xfAll);
                bumpXY(sszP, dW, 0);
                if (scfg.anchor === "left") bumpXY(spoP, dW / 2, 0);
                else if (scfg.anchor === "right") bumpXY(spoP, -dW / 2, 0);
                report.shapes = report.shapes || [];
                report.shapes.push({ comp: scomp.name, layer: scfg.layerIndex, name: slyr.name,
                                     dWlocal: Math.round(dW), keys: sszP.numKeys });
            } catch (eSh) {
                report.errors.push("shape failed: " + eSh.toString());
            }
        }

        // ---------- reflows ----------
        for (var rf = 0; rf < (job.reflows || []).length; rf++) {
            try {
                var cfg = job.reflows[rf];
                var comp2 = app.project.itemByID(cfg.compId);
                if (!comp2) continue;
                var anchor = comp2.layer(cfg.anchorIndex);
                var mk = cfg.compId + "|" + cfg.anchorIndex;
                if (!enMetrics[mk]) { report.reflows.push({ comp: comp2.name, skip: "no EN metrics" }); continue; }
                var mNow = measure(anchor, comp2);
                var delta = mNow.bottomComp - enMetrics[mk].bottomComp;
                // allowUp: for a headline split across two stacked layers, a
                // SHORTER translated first clause strands the second one with an
                // oversized gap. Moving it up by the shortfall restores the EN
                // spacing exactly. Opt-in: on a label/value stat cell, moving up
                // would crowd whatever sits above.
                if (delta < -8 && cfg.allowUp) {
                    for (var du = 0; du < cfg.dependents.length; du++) {
                        var depU = comp2.layer(cfg.dependents[du]);
                        var posU = depU.property("Position");
                        if (posU.dimensionsSeparated) {
                            var pyU = depU.property("ADBE Transform Group").property("ADBE Position_1");
                            if (pyU.numKeys > 0) { for (var ku = 1; ku <= pyU.numKeys; ku++) pyU.setValueAtKey(ku, pyU.keyValue(ku) + delta); }
                            else pyU.setValue(pyU.value + delta);
                        } else if (posU.numKeys > 0) {
                            for (var ku2 = 1; ku2 <= posU.numKeys; ku2++) {
                                var vu = posU.keyValue(ku2);
                                posU.setValueAtKey(ku2, vu.length > 2 ? [vu[0], vu[1] + delta, vu[2]] : [vu[0], vu[1] + delta]);
                            }
                        } else {
                            var vu2 = posU.value;
                            posU.setValue(vu2.length > 2 ? [vu2[0], vu2[1] + delta, vu2[2]] : [vu2[0], vu2[1] + delta]);
                        }
                    }
                    report.reflows.push({ comp: comp2.name, delta: delta, dependents: cfg.dependents, up: true });
                } else if (delta > 8) {
                    for (var d = 0; d < cfg.dependents.length; d++) {
                        var dep = comp2.layer(cfg.dependents[d]);
                        var pos = dep.property("Position");
                        if (pos.dimensionsSeparated) {
                            var py = dep.property("ADBE Transform Group").property("ADBE Position_1");
                            if (py.numKeys > 0) { for (var k3 = 1; k3 <= py.numKeys; k3++) py.setValueAtKey(k3, py.keyValue(k3) + delta); }
                            else py.setValue(py.value + delta);
                        } else if (pos.numKeys > 0) {
                            for (var k4 = 1; k4 <= pos.numKeys; k4++) {
                                var v4 = pos.keyValue(k4);
                                pos.setValueAtKey(k4, v4.length > 2 ? [v4[0], v4[1] + delta, v4[2]] : [v4[0], v4[1] + delta]);
                            }
                        } else {
                            var v5 = pos.value;
                            pos.setValue(v5.length > 2 ? [v5[0], v5[1] + delta, v5[2]] : [v5[0], v5[1] + delta]);
                        }
                    }
                    report.reflows.push({ comp: comp2.name, delta: delta, dependents: cfg.dependents });
                } else {
                    report.reflows.push({ comp: comp2.name, delta: delta, skipped: true });
                }
            } catch (eRf) {
                report.errors.push("reflow failed: " + eRf.toString());
            }
        }

        for (var rn = 0; rn < (job.renames || []).length; rn++) {
            var r2 = job.renames[rn];
            var it2 = app.project.itemByID(r2.compId);
            if (it2) it2.name = r2.newName;
        }

        for (var mfk in missingFonts) if (missingFonts.hasOwnProperty(mfk)) report.missingFonts.push(mfk);

        app.project.save(new File(job.saveAs));
        app.endSuppressDialogs(false);
        writeFile(job.reportPath, J(report));
        writeFile(job.donePath, "done");
    }

    try { main(); } catch (eTop) {
        try {
            var job2 = eval("(" + readFile(JOB) + ")");
            writeFile(job2.reportPath, J({ fatal: eTop.toString(), line: eTop.line }));
            writeFile(job2.donePath, "fatal");
        } catch (e2) {}
    }
})();
