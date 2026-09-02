// r2_lib.jsx - shared primitives for the CONNECT round-2 feedback edits.
//
// The DE pass grew these inside one 900-line script; IT, RU, FR and NL all need
// the same ones, so they live here and each language script starts with
//     $.evalFile("C:/Users/ThomasCortebeeck/wolf-video/01_work/scripts/r2_lib.jsx");
// and then uses R2.<fn>. Nothing here writes to disk or saves a project - the
// caller owns that, because a feedback edit must be reviewable before it is kept.
//
// Everything measures rather than models. The traps these exist to avoid:
//   - box-text WIDTH cannot reveal wrapping (a wrapped layer reports the box
//     width), so line count comes from HEIGHT via a calibrated model;
//   - sourceRectAtTime is STALE on shape layers - never drive a shape from it;
//   - setting .text or .fontSize on the whole TextDocument FLATTENS per-character
//     runs, so every write captures runs first and re-applies them after.

var R2 = (function () {
    var api = {};

    api.findComp = function (n) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === n) return it;
        }
        return null;
    };
    api.td = function (ly) {
        return ly.property("ADBE Text Properties").property("ADBE Text Document");
    };
    api.canon = function (s) {
        var o = "", p = String(s || "").replace(/\x03/g, "\r").split("\r");
        for (var i = 0; i < p.length; i++) o += (i ? " / " : "") + p[i].replace(/^\s+|\s+$/g, "");
        return o;
    };
    api.rectC = function (ly, comp, t) {
        comp.time = t;
        var rr = ly.sourceRectAtTime(t, false);
        var p1 = ly.sourcePointToComp([rr.left, rr.top]);
        var p2 = ly.sourcePointToComp([rr.left + rr.width, rr.top + rr.height]);
        return { l: Math.min(p1[0], p2[0]), r: Math.max(p1[0], p2[0]),
                 t: Math.min(p1[1], p2[1]), b: Math.max(p1[1], p2[1]),
                 w: Math.abs(p2[0] - p1[0]), h: Math.abs(p2[1] - p1[1]),
                 cx: (p1[0] + p2[0]) / 2, cy: (p1[1] + p2[1]) / 2 };
    };
    // comp px per source unit - the whole parent chain, measured not modelled
    api.kFactor = function (ly, comp, t) {
        comp.time = t;
        var a = ly.sourcePointToComp([0, 0]), b = ly.sourcePointToComp([100, 0]);
        return Math.sqrt((b[0] - a[0]) * (b[0] - a[0]) + (b[1] - a[1]) * (b[1] - a[1])) / 100;
    };
    // Calibrate the height model against a line count read off the DELIVERED
    // frame: h = E + (n-1)*pitch, with E (ascender/descender padding) unknown
    // but proportional to fontSize.
    // Write a document-level leading through the static value or every keyframe.
    api.putLeading = function (tdp, lead) {
        if (tdp.numKeys > 0) {
            for (var k = 1; k <= tdp.numKeys; k++) {
                var dk = tdp.keyValue(k); dk.leading = lead; tdp.setValueAtKey(k, dk);
            }
            return;
        }
        var d = tdp.value; d.leading = lead; tdp.setValue(d);
    };
    api.lineModel = function (ly, comp, t, nNow) {
        var k = api.kFactor(ly, comp, t), d = api.td(ly).value;
        return { k: k, size0: d.fontSize, E: api.rectC(ly, comp, t).h - (nNow - 1) * d.leading * k };
    };
    api.linesNow = function (ly, comp, t, m) {
        var d = api.td(ly).value;
        var E = m.E * (d.fontSize / m.size0);
        return Math.round((api.rectC(ly, comp, t).h - E) / (d.leading * m.k)) + 1;
    };
    api.pitchOf = function (ly, comp, t, m) { return api.td(ly).value.leading * m.k; };

    // Measure the CURRENT line count with no font metrics and no calibration:
    // bump leading by +100 source units and see how much the rect grew. The
    // growth is exactly (lines-1) * 100 * k, because the unknown ascender/
    // descender padding is identical before and after and cancels.
    //
    // Returns {lines, suspect}. `suspect` is true when the probe moved nothing,
    // which means the layer carries PER-CHARACTER leading (the document-level
    // value is then ignored) - it reports 1 line and must not be trusted. That
    // silent failure already produced three false "1 line" readings on DE.
    api.countLines = function (ly, comp, t) {
        var tdp = api.td(ly), d = tdp.value;
        var k = api.kFactor(ly, comp, t);
        var h0 = api.rectC(ly, comp, t).h;
        var lead0 = d.leading;
        var runs = api.captureRuns(tdp);
        // KEYFRAME-AWARE: setValue throws outright on a keyed Source Text, and
        // it threw here rather than in the op itself - RU Range Analyzer_3's
        // title has 3 keys, so widenLines died inside its own measurement step
        // with the caller looking innocent. Probe through every key instead.
        api.putLeading(tdp, lead0 + 100);
        var h1 = api.rectC(ly, comp, t).h;
        // restore exactly, runs included - setValue on the doc flattens them
        api.putLeading(tdp, lead0);
        api.applyRuns(tdp, runs, String(tdp.value.text).length, 1.0);
        var grew = (h1 - h0) / (100 * k);
        var n = Math.round(grew) + 1;
        if (n < 1) n = 1;
        return { lines: n, suspect: (h1 - h0) < 1, grew: grew };
    };
    // Build the height model from a measured line count in one step.
    api.modelFor = function (ly, comp, t, logf) {
        var c = api.countLines(ly, comp, t);
        if (c.suspect && logf)
            logf("      countLines SUSPECT (per-character leading) - treating as " + c.lines);
        var m = api.lineModel(ly, comp, t, c.lines);
        m.nNow = c.lines;
        m.suspect = c.suspect;
        return m;
    };

    // ---- run-preserving text writes ------------------------------------
    api.captureRuns = function (tdp) {
        var d = tdp.value, n = String(d.text).length, runs = [];
        for (var i = 0; i < n; i++) {
            var cr = d.characterRange(i, i + 1);
            var f = "", s = 0, c = null, ld = 0;
            try { f = cr.font; } catch (e) {}
            try { s = cr.fontSize; } catch (e) {}
            try { ld = cr.leading; } catch (e) {}
            try { c = cr.fillColor; } catch (e) {}
            var key = f + "|" + s + "|" + ld + "|" + (c ? c.join(",") : "");
            if (runs.length && runs[runs.length - 1].key === key) runs[runs.length - 1].end = i + 1;
            else runs.push({ start: i, end: i + 1, key: key, font: f, size: s, leading: ld, color: c });
        }
        return runs;
    };
    api.runsLabel = function (runs) {
        var o = [];
        for (var i = 0; i < runs.length; i++)
            o.push(runs[i].start + "-" + runs[i].end + ":" + runs[i].size.toFixed(1) + "/" + runs[i].font);
        return "[" + o.join(", ") + "]";
    };
    api.applyRuns = function (tdp, runs, newLen, sizeRatio) {
        // A keyframed Source Text rejects setValue exactly as setText does, so
        // style the value at every key instead of the (illegal) static value.
        if (tdp.numKeys > 0) {
            for (var kk = 1; kk <= tdp.numKeys; kk++) {
                var dk = tdp.keyValue(kk);
                for (var j = 0; j < runs.length; j++) {
                    var a2 = runs[j].start, b2 = (j === runs.length - 1) ? newLen : runs[j].end;
                    if (b2 > newLen) b2 = newLen;
                    if (a2 >= b2) continue;
                    var cr2 = dk.characterRange(a2, b2);
                    try { cr2.font = runs[j].font; } catch (e) {}
                    try { cr2.fontSize = runs[j].size * sizeRatio; } catch (e2) {}
                    try { if (runs[j].leading) cr2.leading = runs[j].leading * sizeRatio; } catch (e3) {}
                    try { if (runs[j].color) cr2.fillColor = runs[j].color; } catch (e4) {}
                }
                tdp.setValueAtKey(kk, dk);
            }
            return;
        }
        var d = tdp.value;
        for (var i = 0; i < runs.length; i++) {
            var a = runs[i].start, b = (i === runs.length - 1) ? newLen : runs[i].end;
            if (b > newLen) b = newLen;
            if (a >= b) continue;
            var cr = d.characterRange(a, b);
            try { cr.font = runs[i].font; } catch (e) {}
            try { cr.fontSize = runs[i].size * sizeRatio; } catch (e2) {}
            try { if (runs[i].leading) cr.leading = runs[i].leading * sizeRatio; } catch (e3) {}
            try { if (runs[i].color) cr.fillColor = runs[i].color; } catch (e4) {}
        }
        tdp.setValue(d);
    };
    // Some layers hold their copy in Source-Text KEYFRAMES rather than a static
    // value; AE then refuses setValue outright ("Can not call setValue() on a
    // property with keyframes"). Write every keyframe instead, so the replacement
    // holds for the whole animation rather than only at the moment sampled.
    api.setText = function (ly, newText) {
        var tdp = api.td(ly), runs = api.captureRuns(tdp);
        if (tdp.numKeys > 0) {
            for (var k = 1; k <= tdp.numKeys; k++) {
                var dk = tdp.keyValue(k);
                dk.text = newText;
                tdp.setValueAtKey(k, dk);
            }
            // runs live per keyframe; re-apply against the current time's value
            api.applyRuns(tdp, runs, newText.length, 1.0);
            return runs;
        }
        var d = tdp.value; d.text = newText; tdp.setValue(d);
        api.applyRuns(tdp, runs, newText.length, 1.0);
        return runs;
    };
    // Remove a phrase from the MIDDLE of a styled paragraph.
    //
    // setText cannot do this safely. Runs are stored as character ranges, and
    // applyRuns re-applies them at their ORIGINAL indices - so deleting 24
    // characters from the middle leaves every run after the cut pointing 24
    // characters too far right, and the bolding lands on the wrong words. Here
    // the run boundaries are re-mapped across the cut instead.
    //
    // Also swallows one adjacent space so "les tendances haussieres et
    // baissieres de la demande" becomes "les tendances de la demande" rather
    // than leaving a double space.
    api.removeText = function (ly, phrase, logf) {
        var tdp = api.td(ly), runs = api.captureRuns(tdp);
        var txt = String(tdp.value.text);
        var i = txt.indexOf(phrase);
        if (i < 0) {
            var lc = txt.toLowerCase().indexOf(String(phrase).toLowerCase());
            if (lc < 0) { if (logf) logf("      phrase not found: '" + phrase + "'"); return false; }
            i = lc;
        }
        var cut = phrase.length;
        // prefer eating the FOLLOWING space; else the preceding one
        if (txt.charAt(i + cut) === " ") cut += 1;
        else if (i > 0 && txt.charAt(i - 1) === " ") { i -= 1; cut += 1; }
        var newText = txt.substring(0, i) + txt.substring(i + cut);

        function map(x) {
            if (x <= i) return x;
            if (x >= i + cut) return x - cut;
            return i;
        }
        var newRuns = [];
        for (var r = 0; r < runs.length; r++) {
            var a = map(runs[r].start), b = map(runs[r].end);
            if (b > a) newRuns.push({ start: a, end: b, font: runs[r].font, size: runs[r].size,
                                      leading: runs[r].leading, color: runs[r].color });
        }
        var d = tdp.value; d.text = newText; tdp.setValue(d);
        api.applyRuns(tdp, newRuns, newText.length, 1.0);
        if (logf) logf("      removed " + cut + " chars at " + i + "; runs " + runs.length +
                       " -> " + newRuns.length);
        return true;
    };

    api.scaleSize = function (ly, ratio) {
        var tdp = api.td(ly), runs = api.captureRuns(tdp);
        api.applyRuns(tdp, runs, String(tdp.value.text).length, ratio);
    };
    // Set a box-text width. KEYFRAME-AWARE: a Source-Text property with keys
    // rejects setValue outright, so RU Range Analyzer_3's title (3 keys) threw
    // rather than widening. Write every key instead, exactly as setText does.
    //
    // keepCentre re-anchors the box so a CENTRE-justified block does not slide.
    // boxTextSize grows the box to the RIGHT of boxTextPos, so widening a
    // centred layer moves its text right by half the delta - which is what put
    // IT API Feed_2's "ACCESSO AL DATABASE" off-centre against the two lines
    // beneath it. Shifting boxTextPos left by delta/2 keeps the centre fixed.
    api.setBoxW = function (ly, w, keepCentre) {
        var tdp = api.td(ly);
        function paint(d) {
            var w0 = d.boxTextSize[0];
            d.boxTextSize = [w, d.boxTextSize[1]];
            if (keepCentre) {
                try {
                    var pos = d.boxTextPos;
                    d.boxTextPos = [pos[0] - (w - w0) / 2, pos[1]];
                } catch (e) {}
            }
        }
        if (tdp.numKeys > 0) {
            for (var k = 1; k <= tdp.numKeys; k++) {
                var dk = tdp.keyValue(k); paint(dk); tdp.setValueAtKey(k, dk);
            }
            return;
        }
        var d2 = tdp.value; paint(d2); tdp.setValue(d2);
    };
    // Box text CLIPS whatever does not fit vertically. A one-line box handed a
    // two-line string therefore renders the second line as NOTHING - silently,
    // and invisibly to the fit report, which measures the text and not the box.
    // Growing the height is part of any edit that adds a line to box text.
    api.setBoxH = function (ly, h) {
        var tdp = api.td(ly);
        function paint(d) { d.boxTextSize = [d.boxTextSize[0], h]; }
        if (tdp.numKeys > 0) {
            for (var k = 1; k <= tdp.numKeys; k++) {
                var dk = tdp.keyValue(k); paint(dk); tdp.setValueAtKey(k, dk);
            }
            return;
        }
        var d2 = tdp.value; paint(d2); tdp.setValue(d2);
    };
    // Restore a text layer to an EXPLICIT, fully-stated state: text, size,
    // leading, box geometry and character runs, every one given as a literal.
    //
    // Ratio ops cannot express "put it back exactly as it shipped". RU TecDoc_1
    // needed the DELIVERED headline returned after a re-fit took it to 88.6 pt
    // - smaller than the body beneath it - and left the run boundary at char 32
    // mid-word, rendering "ДAННЫЕ,". Recovering that by multiplying the current
    // value compounds the very rounding that produced it; the frozen aep holds
    // the real numbers, so they are written here verbatim instead.
    //
    //   o = { text, size, leading, boxW, boxH, boxPos:[x,y],
    //         runs: [[start, end, font, size, leading], ...] }
    // Every field is optional. A run end of -1 means "to the end of the string".
    //
    // Two passes, because assigning `text` resets character styling to the
    // document default - exactly as setText/applyRuns already do it here.
    api.setBlock = function (ly, o) {
        var tdp = api.td(ly);
        function geom(d) {
            if (o.text !== undefined) d.text = o.text;
            if (o.boxW !== undefined || o.boxH !== undefined) {
                try {
                    var bs = d.boxTextSize;
                    d.boxTextSize = [o.boxW === undefined ? bs[0] : o.boxW,
                                     o.boxH === undefined ? bs[1] : o.boxH];
                } catch (e0) {}
            }
            if (o.boxPos !== undefined) {
                try { d.boxTextPos = [o.boxPos[0], o.boxPos[1]]; } catch (e1) {}
            }
            if (o.size !== undefined) d.fontSize = o.size;
            if (o.leading !== undefined) d.leading = o.leading;
        }
        function style(d) {
            var segs = o.runs || [], len = String(d.text).length;
            for (var i = 0; i < segs.length; i++) {
                var a = segs[i][0], b = (segs[i][1] < 0) ? len : segs[i][1];
                if (b > len) b = len;
                if (a >= b) continue;
                var cr = d.characterRange(a, b);
                try { cr.font = segs[i][2]; } catch (e2) {}
                if (segs[i][3] !== undefined) { try { cr.fontSize = segs[i][3]; } catch (e3) {} }
                if (segs[i][4] !== undefined) { try { cr.leading = segs[i][4]; } catch (e4) {} }
            }
        }
        if (tdp.numKeys > 0) {
            for (var k = 1; k <= tdp.numKeys; k++) {
                var dk = tdp.keyValue(k); geom(dk); tdp.setValueAtKey(k, dk);
            }
            for (var k2 = 1; k2 <= tdp.numKeys; k2++) {
                var dk2 = tdp.keyValue(k2); style(dk2); tdp.setValueAtKey(k2, dk2);
            }
            return;
        }
        var dA = tdp.value; geom(dA); tdp.setValue(dA);
        var dB = tdp.value; style(dB); tdp.setValue(dB);
    };
    // Apply EXPLICIT style segments [[start, end, font], ...]; end -1 means "to
    // the end of the string".
    //
    // setText re-applies the OLD runs at their ORIGINAL character indices, so a
    // replacement of a different shape drags the bolding onto whatever now sits
    // at those offsets. IT Range Analyzer_1 came back reading "veicoli Per cui
    // fare scorta di pRODOTTI" - one bold letter at each end of the old run.
    // The intent cannot be recovered from the old offsets, so the segments have
    // to be stated explicitly alongside the replacement text.
    api.setRuns = function (ly, segs) {
        var tdp = api.td(ly), n = 0;
        function paint(d) {
            var len = String(d.text).length;
            for (var i = 0; i < segs.length; i++) {
                var a = segs[i][0], b = (segs[i][1] < 0) ? len : segs[i][1];
                if (b > len) b = len;
                if (a >= b) continue;
                try { d.characterRange(a, b).font = segs[i][2]; n++; } catch (e) {}
            }
        }
        if (tdp.numKeys > 0) {
            for (var k = 1; k <= tdp.numKeys; k++) {
                var dk = tdp.keyValue(k); paint(dk); tdp.setValueAtKey(k, dk);
            }
        } else { var d2 = tdp.value; paint(d2); tdp.setValue(d2); }
        return n;
    };

    // ---- bolding a word --------------------------------------------------
    // Several notes are "bolden <word>". AE needs the POSTSCRIPT name of the
    // bold face, not a style flag, and the family differs by language (RU is
    // Open Sans by brand rule, everything else Titillium). Substituting on the
    // weight token covers both; the caller must confirm on a rendered frame,
    // because AE silently substitutes a missing font rather than failing.
    api.boldName = function (f) {
        var s = String(f);
        var pairs = [[/SemiBold/, "Bold"], [/Semibold/, "Bold"], [/-Regular/, "-Bold"],
                     [/Regular/, "Bold"], [/-Light/, "-Bold"], [/Light/, "Bold"]];
        for (var i = 0; i < pairs.length; i++)
            if (pairs[i][0].test(s)) return s.replace(pairs[i][0], pairs[i][1]);
        return s;
    };
    // Bold every occurrence of `word` in the layer's text. Returns how many it hit.
    // CASE-INSENSITIVE: reviewers quote the RENDERED form ("DE VOS CLIENTS")
    // while the source text is mixed case ("de vos clients") with ALL CAPS
    // applied through fontCapsOption. A literal search finds nothing and the
    // edit silently does nothing.
    api.boldWord = function (ly, word) {
        var tdp = api.td(ly), d = tdp.value, txt = String(d.text), n = 0, from = 0;
        var hay = txt.toLowerCase(), needle = String(word).toLowerCase();
        while (true) {
            var i = hay.indexOf(needle, from);
            if (i < 0) break;
            var cr = d.characterRange(i, i + needle.length);
            var cur = "";
            try { cur = cr.font; } catch (e) {}
            try { cr.font = api.boldName(cur); n++; } catch (e2) {}
            from = i + needle.length;
        }
        if (n) tdp.setValue(d);
        return n;
    };
    api.boldAll = function (ly) {
        var tdp = api.td(ly), d = tdp.value, txt = String(d.text);
        var cr = d.characterRange(0, txt.length);
        var cur = "";
        try { cur = cr.font; } catch (e) {}
        try { cr.font = api.boldName(cur); } catch (e2) {}
        tdp.setValue(d);
    };
    api.setCaps = function (ly, on) {
        var tdp = api.td(ly), d = tdp.value;
        d.fontCapsOption = on ? FontCapsOption.FONT_ALL_CAPS : FontCapsOption.FONT_NORMAL;
        tdp.setValue(d);
    };

    // ---- movement ---------------------------------------------------------
    // Calibrated: probe +100 units, measure what that was worth in comp px,
    // then apply the remainder. Works through any parent/scale chain.
    api.shift = function (ly, comp, t, dx, dy, logf) {
        var pos = ly.property("ADBE Transform Group").property("ADBE Position");
        function bump(ax, delta) {
            if (pos.numKeys === 0) {
                var v = pos.value;
                var nv = [v[0], v[1], v[2] === undefined ? 0 : v[2]];
                nv[ax] += delta; pos.setValue(nv);
            } else {
                for (var k = 1; k <= pos.numKeys; k++) {
                    var kv = pos.keyValue(k);
                    var n2 = [kv[0], kv[1], kv[2] === undefined ? 0 : kv[2]];
                    n2[ax] += delta; pos.setValueAtTime(pos.keyTime(k), n2);
                }
            }
        }
        if (dx) {
            var b0 = api.rectC(ly, comp, t);
            bump(0, 100);
            var per = (api.rectC(ly, comp, t).l - b0.l) / 100;
            if (Math.abs(per) < 1e-6) { bump(0, -100); if (logf) logf("      x calib FAIL"); }
            else bump(0, dx / per - 100);
        }
        if (dy) {
            var b1 = api.rectC(ly, comp, t);
            bump(1, 100);
            var per2 = (api.rectC(ly, comp, t).t - b1.t) / 100;
            if (Math.abs(per2) < 1e-6) { bump(1, -100); if (logf) logf("      y calib FAIL"); }
            else bump(1, dy / per2 - 100);
        }
    };
    // Put the layer's ink centre on (cx, cy). Pass null to leave an axis alone.
    api.centreOn = function (ly, comp, t, cx, cy, logf) {
        var r = api.rectC(ly, comp, t);
        api.shift(ly, comp, t, cx === null ? 0 : cx - r.cx, cy === null ? 0 : cy - r.cy, logf);
        return api.rectC(ly, comp, t);
    };

    // ---- fitting ----------------------------------------------------------
    // Shrink until the layer reports `target` lines or fewer. Preferred over a
    // hard-coded ratio whenever the note states a STRUCTURE ("keep it on one
    // line", "3 lines not 4"): it converges on the LARGEST size that satisfies
    // the note, which is the standing brief. Returns the ratio applied.
    api.fitToLines = function (ly, comp, t, m, target, minRatio, logf) {
        var ratio = 1.0, step = 0.02, guard = 0;
        while (api.linesNow(ly, comp, t, m) > target && ratio > minRatio && guard++ < 40) {
            // scaleSize multiplies the CURRENT size, so the factor is relative
            // to the previous ratio - not the absolute target ratio.
            var next = ratio - step;
            api.scaleSize(ly, next / ratio);
            ratio = next;
        }
        if (logf) logf("      fitToLines target=" + target + " -> ratio " + ratio.toFixed(3) +
                       " lines=" + api.linesNow(ly, comp, t, m));
        return ratio;
    };
    // Grow the box until the layer reports `target` lines or fewer, without
    // touching the type. This is the fix for round 2's dominant defect: the
    // 08-26 re-localize NARROWED boxes, so headlines over-wrap and the upper
    // layer prints through the one beneath it. Bounded by maxRight so a box
    // never grows out through the card art.
    api.widenToLines = function (ly, comp, t, m, target, maxRight, logf, keepCentre) {
        var tdp = api.td(ly), d = tdp.value;
        if (!d.boxText) { if (logf) logf("      widenToLines: not box text"); return 0; }
        var w0 = d.boxTextSize[0], w = w0, guard = 0;
        while (api.linesNow(ly, comp, t, m) > target && guard++ < 60) {
            w += 25;
            api.setBoxW(ly, w, keepCentre);
            var r = api.rectC(ly, comp, t);
            if (maxRight && r.r > maxRight) { w -= 25; api.setBoxW(ly, w, keepCentre); break; }
        }
        if (logf) logf("      widenToLines " + w0.toFixed(1) + " -> " + w.toFixed(1) +
                       " lines=" + api.linesNow(ly, comp, t, m));
        return w - w0;
    };

    // Width of an arbitrary string in this layer's own styling, measured by
    // putting it in a box far too wide to wrap and reading the rect back.
    // Rendered width can never answer this directly: a wrapped box-text layer
    // reports the BOX width, so the string that caused the wrap is invisible.
    // Restores text, box and runs exactly.
    api.measureTextWidth = function (ly, comp, t, s) {
        var tdp = api.td(ly), runs = api.captureRuns(tdp);
        var d0 = tdp.value;
        var text0 = String(d0.text), box0 = d0.boxText ? [d0.boxTextSize[0], d0.boxTextSize[1]] : null;
        var w = 0;
        try {
            var d = tdp.value;
            if (d.boxText) d.boxTextSize = [8000, d.boxTextSize[1]];
            d.text = s;
            tdp.setValue(d);
            w = api.rectC(ly, comp, t).w;
        } catch (e) { w = 0; }
        // restore
        try {
            var dr = tdp.value;
            dr.text = text0;
            if (box0) dr.boxTextSize = box0;
            tdp.setValue(dr);
            api.applyRuns(tdp, runs, text0.length, 1.0);
        } catch (e2) {}
        return w;
    };
    // "Keep the whole word on one line" has an exact test that a line count
    // cannot express: the box must be at least as wide as the longest word.
    // Widen to that, bounded by the container. Returns the units added.
    api.widenForWord = function (ly, comp, t, word, maxRight, padPx, logf) {
        var tdp = api.td(ly), d = tdp.value;
        if (!d.boxText) { if (logf) logf("      widenForWord: not box text"); return 0; }
        var k = api.kFactor(ly, comp, t);
        var need = api.measureTextWidth(ly, comp, t, word);          // comp px
        var w0 = d.boxTextSize[0];
        var haveCompPx = w0 * k;
        var pad = (padPx === undefined ? 12 : padPx);
        if (logf) logf("      word '" + word + "' needs " + need.toFixed(1) +
                       "px, box is " + haveCompPx.toFixed(1) + "px");
        if (need + pad <= haveCompPx) { if (logf) logf("      already fits"); return 0; }
        var wantUnits = (need + pad) / k;
        // never grow through the container edge
        if (maxRight) {
            var r = api.rectC(ly, comp, t);
            var room = (maxRight - r.l) / k;
            if (wantUnits > room) {
                if (logf) logf("      CAPPED by container: want " + wantUnits.toFixed(1) +
                               " units, room " + room.toFixed(1));
                wantUnits = room;
            }
        }
        if (wantUnits <= w0) { if (logf) logf("      no room to widen"); return 0; }
        api.setBoxW(ly, wantUnits);
        if (logf) logf("      boxW " + w0.toFixed(1) + " -> " + wantUnits.toFixed(1) +
                       "  newRight=" + api.rectC(ly, comp, t).r.toFixed(1));
        return wantUnits - w0;
    };

    // Widen a NON-TEXT layer horizontally only - for a matte that was sized to
    // the English copy and now clips a longer translation. Y is left alone: a
    // matte's vertical extent is its reveal window and changing it re-times the
    // animation. Refuses if Scale is keyframed, because a static override would
    // silently fight the animation (the Reco Tool_2 pill lesson).
    api.scaleLayerX = function (ly, comp, t, factor, logf) {
        var sc = ly.property("ADBE Transform Group").property("ADBE Scale");
        if (sc.numKeys > 0) {
            if (logf) logf("      scaleLayerX REFUSED: Scale has " + sc.numKeys + " keyframes");
            return false;
        }
        var before = api.rectC(ly, comp, t);
        var v = sc.value;
        sc.setValue([v[0] * factor, v[1], v.length > 2 ? v[2] : 100]);
        var after = api.rectC(ly, comp, t);
        if (logf) logf("      scaleX " + v[0].toFixed(2) + " -> " + (v[0] * factor).toFixed(2) +
                       "  x " + before.l.toFixed(1) + ".." + before.r.toFixed(1) +
                       " -> " + after.l.toFixed(1) + ".." + after.r.toFixed(1));
        return true;
    };
    // Find a layer by NAME rather than by its text. Needed for mattes, shapes
    // and solids, which carry no text at all and so are invisible to a
    // text-content search.
    api.layerByName = function (comp, name) {
        for (var i = 1; i <= comp.numLayers; i++)
            if (comp.layer(i).name === name) return comp.layer(i);
        return null;
    };

    // "All bulletpoints must be aligned to the middle of the icon and all text
    // should be aligned to the left" - the same comment on DE, RU and FR
    // Reco Tool_4. The bullets live in a Benefits precomp and their LAYER NAMES
    // differ per language (some keep the EN name, some were renamed to the
    // translated copy), so they are identified structurally instead: the gear
    // rings are named "Wheel N", and the bullets are the box-text layers small
    // enough not to be the headline. Both lists are sorted by vertical position
    // and paired in order.
    api.alignBullets = function (host, maxSize, logf) {
        // DISABLED layers are not on screen and must not be counted. RU and FR
        // both carry a fifth bullet row (Wheel 5 + its text) left switched OFF,
        // so counting layers instead of visible ones gave "5 wheels, 4 bullets"
        // and the pairing refused. DE had no such leftover, which is why it
        // paired 4/4 and this went unnoticed.
        var wheels = [], texts = [];
        for (var i = 1; i <= host.numLayers; i++) {
            var ly = host.layer(i);
            if (!ly.enabled) continue;
            if (/^Wheel\s*\d/i.test(ly.name)) { wheels.push(ly); continue; }
            var tdp = null;
            try { tdp = api.td(ly); } catch (e) { continue; }
            if (!tdp) continue;
            var d = tdp.value;
            if (d.boxText && d.fontSize <= maxSize) texts.push(ly);
        }
        var t = 0;
        function cyOf(l) { return api.rectC(l, host, t).cy; }
        wheels.sort(function (a, b) { return cyOf(a) - cyOf(b); });
        texts.sort(function (a, b) { return cyOf(a) - cyOf(b); });
        if (logf) logf("      found " + wheels.length + " wheels, " + texts.length + " bullets");
        if (!wheels.length || wheels.length !== texts.length) {
            if (logf) logf("      REFUSING: counts do not match - pairing would be a guess");
            return false;
        }
        // left edge first: align every bullet to the LEFTMOST one, so nothing
        // moves right (which would crowd the icon column)
        var minL = 1e9;
        for (var q = 0; q < texts.length; q++) minL = Math.min(minL, api.rectC(texts[q], host, t).l);
        for (var q2 = 0; q2 < texts.length; q2++) {
            var ly2 = texts[q2];
            if (api.isMatteRevealed(ly2)) { if (logf) logf("      bullet " + (q2 + 1) + " matte-revealed, skipped"); continue; }
            var r = api.rectC(ly2, host, t);
            var wy = api.rectC(wheels[q2], host, t).cy;
            api.shift(ly2, host, t, minL - r.l, wy - r.cy, null);
            var a = api.rectC(ly2, host, t);
            if (logf) logf("      bullet " + (q2 + 1) + ": l " + r.l.toFixed(1) + "->" + a.l.toFixed(1) +
                           "  cy " + r.cy.toFixed(1) + "->" + a.cy.toFixed(1) +
                           " (icon " + wy.toFixed(1) + ", residual " + (a.cy - wy).toFixed(1) + ")");
        }
        return true;
    };

    // Largest ratio this layer can grow by WITHOUT gaining a line, capped at
    // maxSize. Returns the ratio and leaves the layer at its original size -
    // callers that want a uniform group size need every member's headroom
    // before they can pick one.
    //
    // Line count is the right bound for "make it bigger but keep it one
    // paragraph": growing box text never widens it, it wraps, and the new line
    // is what breaks out of the card.
    api.growHeadroom = function (ly, host, t, maxSize) {
        var m = api.modelFor(ly, host, t, null);
        var lines0 = api.linesNow(ly, host, t, m);
        var size0 = api.td(ly).value.fontSize;
        var ratio = 1.0, step = 0.02, guard = 0;
        while (guard++ < 40) {
            var next = ratio + step;
            if (next * size0 > maxSize) break;
            api.scaleSize(ly, next / ratio);
            if (api.linesNow(ly, host, t, m) > lines0) { api.scaleSize(ly, ratio / next); break; }
            ratio = next;
        }
        api.scaleSize(ly, 1.0 / ratio);
        return { ratio: ratio, size0: size0, lines: lines0 };
    };

    // Grow a bullet list back toward the EN design size. Wolf's note is "font
    // size is too small"; the EN original in these Benefits precomps is 90 and
    // the localized bullets sit at 57.6, because the fitter shrank each one to
    // hold its own line count.
    //
    // Two rules the naive version gets wrong:
    //  - The bound is the LINE COUNT, not the size. Growing box text does not
    //    widen it; it wraps, and an extra line runs into the bullet below.
    //  - The four bullets must end at ONE size (Thomas's standing rule for
    //    sibling text), so every bullet is held to the SMALLEST growth any of
    //    them can take, not to its own maximum.
    // Re-centres on the icons afterwards, because growing changes the height.
    api.growBullets = function (host, maxSize, logf, targetSize) {
        var wheels = [], texts = [];
        for (var i = 1; i <= host.numLayers; i++) {
            var ly = host.layer(i);
            if (!ly.enabled) continue;
            if (/^Wheel\s*\d/i.test(ly.name)) { wheels.push(ly); continue; }
            var tdp = null;
            try { tdp = api.td(ly); } catch (e) { continue; }
            if (!tdp) continue;
            var d = tdp.value;
            if (d.boxText && d.fontSize <= maxSize) texts.push(ly);
        }
        var t = 0;
        function cyOf(l) { return api.rectC(l, host, t).cy; }
        wheels.sort(function (a, b) { return cyOf(a) - cyOf(b); });
        texts.sort(function (a, b) { return cyOf(a) - cyOf(b); });
        if (logf) logf("      found " + wheels.length + " wheels, " + texts.length + " bullets");
        if (!wheels.length || wheels.length !== texts.length) {
            if (logf) logf("      REFUSING: counts do not match - pairing would be a guess");
            return false;
        }

        // targetSize: grow to an explicit size instead of to the line-count
        // ceiling. Used when a KNOWN-GOOD size exists in another language - FR
        // was taken to DE's 61.2 rather than to a ratio nobody had seen - and
        // it deliberately permits one extra wrapped line, which the ~460px
        // pitch between the icons has room for. Verify on a frame.
        if (typeof targetSize === "number" && targetSize > 0) {
            var cur = api.td(texts[0]).value.fontSize;
            var f = targetSize / cur;
            if (logf) logf("      targetSize " + targetSize.toFixed(1) + " from " + cur.toFixed(1) +
                           " (x" + f.toFixed(3) + ")");
            for (var qt = 0; qt < texts.length; qt++) api.scaleSize(texts[qt], f);
        } else {
        var best = 1e9;
        for (var q = 0; q < texts.length; q++) {
            var ly2 = texts[q];
            var m = api.modelFor(ly2, host, t, null);
            var lines0 = api.linesNow(ly2, host, t, m);
            var size0 = api.td(ly2).value.fontSize;
            var ratio = 1.0, step = 0.02, guard = 0;
            while (ratio * size0 < maxSize && guard++ < 40) {
                var next = ratio + step;
                if (next * size0 > maxSize) break;
                api.scaleSize(ly2, next / ratio);
                if (api.linesNow(ly2, host, t, m) > lines0) {
                    api.scaleSize(ly2, ratio / next);   // back off the last step
                    break;
                }
                ratio = next;
            }
            api.scaleSize(ly2, 1.0 / ratio);            // restore; the group size wins
            if (logf) logf("      bullet " + (q + 1) + ": " + size0.toFixed(1) +
                           " could grow to " + (size0 * ratio).toFixed(1) +
                           " (x" + ratio.toFixed(3) + ", " + lines0 + " line(s))");
            if (ratio < best) best = ratio;
        }
        if (best <= 1.0001) { if (logf) logf("      no headroom - leaving the size alone"); return false; }
        if (logf) logf("      group growth x" + best.toFixed(3));
        for (var q2 = 0; q2 < texts.length; q2++) api.scaleSize(texts[q2], best);
        }

        // growing changed every height, so redo the icon centring
        var minL = 1e9;
        for (var q3 = 0; q3 < texts.length; q3++) minL = Math.min(minL, api.rectC(texts[q3], host, t).l);
        for (var q4 = 0; q4 < texts.length; q4++) {
            var ly4 = texts[q4];
            if (api.isMatteRevealed(ly4)) { if (logf) logf("      bullet " + (q4 + 1) + " matte-revealed, not moved"); continue; }
            var r = api.rectC(ly4, host, t);
            var wy = api.rectC(wheels[q4], host, t).cy;
            api.shift(ly4, host, t, minL - r.l, wy - r.cy, null);
            var a = api.rectC(ly4, host, t);
            if (logf) logf("      bullet " + (q4 + 1) + " now size " + api.td(ly4).value.fontSize.toFixed(1) +
                           "  l=" + a.l.toFixed(1) + " cy=" + a.cy.toFixed(1) +
                           " (icon " + wy.toFixed(1) + ")");
        }
        return true;
    };

    api.subComp = function (comp, nameRe) {
        for (var i = 1; i <= comp.numLayers; i++) {
            var L = comp.layer(i);
            if (L.source instanceof CompItem && nameRe.test(L.source.name)) return L.source;
        }
        return null;
    };
    api.usedBy = function (item) {
        var o = [];
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (!(it instanceof CompItem)) continue;
            for (var k = 1; k <= it.numLayers; k++)
                if (it.layer(k).source === item) { o.push(it.name); break; }
        }
        return o;
    };
    // A layer revealed by an alpha track matte must NOT be moved - the reveal
    // is geometry-tuned and the first line vanishes from the render. Call this
    // before any shift and skip the layer if it returns true.
    api.isMatteRevealed = function (ly) {
        try { return ly.trackMatteType !== TrackMatteType.NO_TRACK_MATTE; } catch (e) { return false; }
    };
    return api;
})();
