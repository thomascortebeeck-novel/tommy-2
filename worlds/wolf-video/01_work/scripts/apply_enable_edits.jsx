// apply_enable_edits.jsx - SURGICAL edits to a DELIVERED WL ENABLE project.
//
// Reads  01_work/enable_edits.json
//   {"lang":"ES","dryRun":false,"edits":[
//     {"comp":"<localized comp name>","layer":"L7","op":"fontScale",
//      "factor":0.9,"expect":{"fontSize":87.47},"reason":"..."},
//     {"...,"op":"fontSize","value":78},
//     {"...,"op":"moveXY","dx":0,"dy":-30,"expect":{"position":[982.1,1323.4]}},
//     {"...,"op":"boxW","value":1400},
//     {"...,"op":"text","current":"old\r","new":"new\r"}
//   ]}
// Writes 01_work/enable_edits_out.txt (+ .done)
//
// It NEVER rebuilds from the EN master. The fitter has moved on since these
// languages were localized, so re-localizing to satisfy one note re-fits all 31
// comps and drifts every layer the client already approved.
//
// Guards, all of which have earned their place on this project:
//   * every edit may carry `expect`; if the aep does not match what the plan
//     measured, the edit is SKIPPED. A plan built on a stale dump must not
//     overwrite a layer it never saw.
//   * fontScale walks the STYLE RUNS and scales each - setting fontSize on the
//     whole document would flatten the bold/regular emphasis the deck defines.
//   * moveXY bumps every KEYFRAME when the property is animated; setValue on a
//     keyframed property pokes one time and silently leaves the keys.
//   * a precomp layer key is refused when the precomp is used by more than one
//     comp, unless the edit says "shared":true - editing inside a shared
//     precomp changes approved comps too.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var FOLDER = REPO + "/00_source/aep_sources/" +
        "EN_WL_AMF_2026_360 Tree_Enable pillar folder/";
    var jobFile = REPO + "/01_work/enable_edits.json";
    var out = REPO + "/01_work/enable_edits_out.txt";
    var res = [];
    function log(s) { res.push(s); }
    function findComp(name) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === name) return it;
        }
        return null;
    }
    function usedBy(item) {
        var n = 0;
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (!(it instanceof CompItem)) continue;
            for (var L = 1; L <= it.numLayers; L++) {
                if (it.layer(L).source === item) { n++; break; }
            }
        }
        return n;
    }
    function resolve(comp, key) {
        var host = comp, rest = key, bar = key.indexOf("|"), shared = false;
        if (bar >= 0) {
            var pname = key.substring(0, bar);
            rest = key.substring(bar + 1);
            host = null;
            for (var L = 1; L <= comp.numLayers; L++) {
                var s = comp.layer(L).source;
                if (s instanceof CompItem && s.name === pname) { host = s; break; }
            }
            if (!host) return null;
            shared = usedBy(host) > 1;
        }
        var m = rest.match(/^L(\d+)$/);
        if (!m) return null;
        var i = parseInt(m[1], 10);
        if (i < 1 || i > host.numLayers) return null;
        return { layer: host.layer(i), shared: shared, hostName: host.name };
    }
    function stOf(ly) {
        try { return ly.property("ADBE Text Properties").property("ADBE Text Document"); }
        catch (e) { return null; }
    }
    function canon(s) {
        s = String(s === null || s === undefined ? "" : s);
        var o = "", parts = s.replace(/\x03/g, "\r").split("\r");
        for (var i = 0; i < parts.length; i++) {
            o += (i ? "\r" : "") + parts[i].replace(/^\s+|\s+$/g, "");
        }
        return o.replace(/^\s+|\s+$/g, "");
    }
    // Word multiset as a sortable key. Round 2's largest complaint class
    // ("You removed words and should never do that", x13) was caused by
    // implementing "add a line break between X and Y" as a whole-text retype
    // that silently dropped tokens. So the rule is enforced HERE, at the point
    // of application, not by a checker run afterwards: a break-only edit must
    // be word-preserving, and any `text` op that LOSES a word is refused
    // unless it explicitly declares allowWordLoss.
    function wordsKey(s) {
        s = String(s === null || s === undefined ? "" : s);
        s = s.replace(/[\r\n\x03]/g, " ").replace(/[‘’]/g, "'");
        var raw = s.toLowerCase().split(/[^0-9a-zÀ-ɏЀ-ӿ']+/i);
        var w = [];
        for (var i = 0; i < raw.length; i++) {
            var t = raw[i].replace(/^'+|'+$/g, "");
            if (t.length) w.push(t);
        }
        w.sort();
        return w.join(" ");
    }
    function lostWords(oldS, newS) {
        var a = wordsKey(oldS).split(" "), b = wordsKey(newS).split(" ");
        var have = {}, k;
        for (var i = 0; i < b.length; i++) {
            if (!b[i]) continue;
            have[b[i]] = (have[b[i]] || 0) + 1;
        }
        var lost = [];
        for (var j = 0; j < a.length; j++) {
            k = a[j];
            if (!k) continue;
            if (have[k]) { have[k]--; } else { lost.push(k); }
        }
        return lost;
    }
    // [{from,to,size}] - the layer's own style runs, read one character at a time
    // grouped by SIZE and FONT - bold/regular emphasis is routinely a font
    // swap (e.g. Titillium-Regular -> Titillium-Semibold) at the SAME size,
    // so a size-only grouping treats it as one run and, once AE resets a
    // layer's styling on a whole-text assignment, the emphasis never gets
    // reapplied. Cost a real regression: "POLARIS Laboratories(R)" silently
    // lost its bold on Lubriscan Oil Analysis_4 before this was caught.
    function runsOf(v) {
        var runs = [], n = v.text.length, i = 0;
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
    function bumpXY(prop, dx, dy) {
        if (prop.numKeys > 0) {
            for (var k = 1; k <= prop.numKeys; k++) {
                var v = prop.keyValue(k);
                prop.setValueAtKey(k, [v[0] + dx, v[1] + dy]);
            }
            return "keys:" + prop.numKeys;
        }
        var v0 = prop.value;
        prop.setValue([v0[0] + dx, v0[1] + dy]);
        return "static";
    }
    try {
        var f = new File(jobFile); f.encoding = "UTF-8"; f.open("r");
        var job = eval("(" + f.read() + ")"); f.close();
        var LANG = job.lang;
        var DRY = job.dryRun ? true : false;
        var want = LANG + "_WL_AMF_2026_360 Tree_Enable pillar.aep";
        if (!app.project.file || decodeURI(app.project.file.name) !== want) {
            try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC) {}
            app.open(new File(FOLDER + want));
        }
        log("project=" + decodeURI(app.project.file.name) + (DRY ? "  [DRY RUN]" : ""));

        var applied = 0, skipped = 0, touched = {};
        for (var i = 0; i < job.edits.length; i++) {
            var e = job.edits[i];
            var tag = e.comp.replace(/.*HOME-ENABLE-[^_]+_/, "") + " " + e.layer +
                      " " + e.op;
            var comp = findComp(e.comp);
            if (!comp) { log("SKIP " + tag + ": comp not found"); skipped++; continue; }
            var r = resolve(comp, e.layer);
            if (!r) { log("SKIP " + tag + ": layer not resolved"); skipped++; continue; }
            if (r.shared && !e.shared) {
                log("SKIP " + tag + ": precomp '" + r.hostName + "' is used by more " +
                    "than one comp - editing it would change approved comps too");
                skipped++; continue;
            }
            var ly = r.layer;
            var td = stOf(ly);

            // ---- guards --------------------------------------------------
            var bad = null;
            if (e.expect) {
                if (e.expect.fontSize !== undefined) {
                    if (!td) bad = "not a text layer";
                    else if (Math.abs(td.value.fontSize - e.expect.fontSize) > 0.05) {
                        bad = "fontSize is " + td.value.fontSize.toFixed(3) +
                              ", plan measured " + e.expect.fontSize;
                    }
                }
                if (!bad && e.expect.position !== undefined) {
                    var pv = ly.property("ADBE Transform Group")
                               .property("ADBE Position").value;
                    if (Math.abs(pv[0] - e.expect.position[0]) > 0.5 ||
                        Math.abs(pv[1] - e.expect.position[1]) > 0.5) {
                        bad = "position is [" + pv[0].toFixed(1) + "," +
                              pv[1].toFixed(1) + "], plan measured [" +
                              e.expect.position[0] + "," + e.expect.position[1] + "]";
                    }
                }
                if (!bad && e.expect.text !== undefined) {
                    if (!td) bad = "not a text layer";
                    else if (canon(td.value.text) !== canon(e.expect.text)) {
                        bad = "text differs from the plan";
                    }
                }
            }
            if (bad) { log("SKIP " + tag + ": " + bad); skipped++; continue; }

            // ---- ops -----------------------------------------------------
            var did = "";
            if (e.op === "fontScale" || e.op === "fontSize") {
                if (!td) { log("SKIP " + tag + ": not a text layer"); skipped++; continue; }
                var v = td.value;
                var rs = runsOf(v);
                var parts = [];
                for (var k = 0; k < rs.length; k++) {
                    var ns = (e.op === "fontScale") ? rs[k].size * e.factor : e.value;
                    ns = Math.round(ns * 1000) / 1000;
                    if (!DRY) v.characterRange(rs[k].from, rs[k].to).fontSize = ns;
                    parts.push(rs[k].size.toFixed(2) + "->" + ns.toFixed(2));
                }
                if (!DRY) td.setValue(v);
                did = "size " + parts.join(", ");
            } else if (e.op === "moveXY") {
                var pp = ly.property("ADBE Transform Group").property("ADBE Position");
                var before = pp.value;
                var how = DRY ? "dry" : bumpXY(pp, e.dx || 0, e.dy || 0);
                did = "move [" + (e.dx || 0) + "," + (e.dy || 0) + "] (" + how +
                      ") from [" + before[0].toFixed(1) + "," + before[1].toFixed(1) + "]";
            } else if (e.op === "boxW") {
                if (!td) { log("SKIP " + tag + ": not a text layer"); skipped++; continue; }
                var v2 = td.value;
                if (!v2.boxText) { log("SKIP " + tag + ": not box text"); skipped++; continue; }
                var oldW = v2.boxTextSize[0];
                if (!DRY) {
                    v2.boxTextSize = [e.value, v2.boxTextSize[1]];
                    td.setValue(v2);
                }
                did = "boxW " + oldW.toFixed(1) + " -> " + e.value;
            } else if (e.op === "boxH") {
                if (!td) { log("SKIP " + tag + ": not a text layer"); skipped++; continue; }
                var v2h = td.value;
                if (!v2h.boxText) { log("SKIP " + tag + ": not box text"); skipped++; continue; }
                var oldH = v2h.boxTextSize[1];
                if (!DRY) {
                    v2h.boxTextSize = [v2h.boxTextSize[0], e.value];
                    td.setValue(v2h);
                }
                did = "boxH " + oldH.toFixed(1) + " -> " + e.value;
            } else if (e.op === "text") {
                if (!td) { log("SKIP " + tag + ": not a text layer"); skipped++; continue; }
                var v3 = td.value;
                if (canon(v3.text) !== canon(e.current)) {
                    log("SKIP " + tag + ": current text differs from the plan" +
                        "\n      aep : " + canon(v3.text).substring(0, 110) +
                        "\n      plan: " + canon(e.current).substring(0, 110));
                    skipped++; continue;
                }
                if (canon(v3.text) === canon(e["new"])) {
                    log("NOOP " + tag + ": already correct"); continue;
                }
                var lost3 = lostWords(v3.text, e["new"]);
                if (lost3.length && !e.allowWordLoss) {
                    log("REFUSE " + tag + ": this edit DROPS word(s) [" +
                        lost3.join(", ") + "]. A line-break edit must be " +
                        "word-preserving - use op 'rebreak', or set " +
                        "allowWordLoss:true if the comment really asked for a " +
                        "deletion.");
                    skipped++; continue;
                }
                // keep the style runs: they are character offsets, so re-apply
                // them after the text swap or the emphasis is lost
                var keep = runsOf(v3);
                if (!DRY) {
                    v3.text = e["new"];
                    td.setValue(v3);
                    var v4 = td.value;
                    for (var q = 0; q < keep.length; q++) {
                        var to = Math.min(keep[q].to, v4.text.length);
                        if (keep[q].from >= to) continue;
                        v4.characterRange(keep[q].from, to).fontSize = keep[q].size;
                        v4.characterRange(keep[q].from, to).font = keep[q].font;
                    }
                    td.setValue(v4);
                }
                did = "text -> " + String(e["new"]).replace(/\r/g, " | ").substring(0, 110);
            } else if (e.op === "fillColor") {
                // recolour explicit character ranges, e.g. "make TOTAALOPLOSSINGEN
                // cyan". Colour is [r,g,b] 0-1, the same space characterRange
                // reports, and only the named ranges are touched.
                if (!td) { log("SKIP " + tag + ": not a text layer"); skipped++; continue; }
                var v8 = td.value;
                var parts8 = [];
                for (var cI = 0; cI < e.runs.length; cI++) {
                    var cr = e.runs[cI];
                    var to8 = Math.min(cr.to, v8.text.length);
                    if (cr.from >= to8) continue;
                    if (!DRY) v8.characterRange(cr.from, to8).fillColor = cr.color;
                    parts8.push(cr.from + "-" + to8 + "->[" + cr.color.join(",") + "]");
                }
                if (!DRY) td.setValue(v8);
                did = "fillColor " + parts8.join(", ");
            } else if (e.op === "rebreak") {
                // Re-break a paragraph WITHOUT retyping it. The plan supplies
                // the lines it wants; the words must be exactly the words that
                // are already there, or the edit is refused. This is the safe
                // form of the round-1 edit that lost words, and it is how
                // Julissa writes the notes ("Line 1: ... Line 2: ...").
                if (!td) { log("SKIP " + tag + ": not a text layer"); skipped++; continue; }
                var v6 = td.value;
                if (e.current !== undefined && canon(v6.text) !== canon(e.current)) {
                    log("SKIP " + tag + ": current text differs from the plan" +
                        "\n      aep : " + canon(v6.text).substring(0, 110) +
                        "\n      plan: " + canon(e.current).substring(0, 110));
                    skipped++; continue;
                }
                var newTxt = e.lines.join("\r");
                var lost6 = lostWords(v6.text, newTxt);
                var gain6 = lostWords(newTxt, v6.text);
                if (lost6.length || gain6.length) {
                    log("REFUSE " + tag + ": rebreak is not word-preserving" +
                        (lost6.length ? "  dropped[" + lost6.join(", ") + "]" : "") +
                        (gain6.length ? "  added[" + gain6.join(", ") + "]" : ""));
                    skipped++; continue;
                }
                if (canon(v6.text) === canon(newTxt)) {
                    log("NOOP " + tag + ": already broken that way"); continue;
                }
                var keep6 = runsOf(v6);
                if (!DRY) {
                    v6.text = newTxt;
                    td.setValue(v6);
                    var v7 = td.value;
                    for (var q6 = 0; q6 < keep6.length; q6++) {
                        var to6 = Math.min(keep6[q6].to, v7.text.length);
                        if (keep6[q6].from >= to6) continue;
                        v7.characterRange(keep6[q6].from, to6).fontSize = keep6[q6].size;
                        v7.characterRange(keep6[q6].from, to6).font = keep6[q6].font;
                    }
                    td.setValue(v7);
                }
                did = "rebreak -> " + newTxt.replace(/\r/g, " | ").substring(0, 110);
            } else if (e.op === "restyle") {
                // repairs a layer whose text is already correct but whose
                // per-run FONT was lost (e.g. a prior "text" op that only
                // preserved fontSize) - sets font on explicit char ranges,
                // no text/NOOP check since content isn't changing.
                if (!td) { log("SKIP " + tag + ": not a text layer"); skipped++; continue; }
                var v5 = td.value;
                var parts5 = [];
                for (var rI = 0; rI < e.runs.length; rI++) {
                    var rr = e.runs[rI];
                    var toR = Math.min(rr.to, v5.text.length);
                    if (rr.from >= toR) continue;
                    if (!DRY) v5.characterRange(rr.from, toR).font = rr.font;
                    parts5.push(rr.from + "-" + toR + "->" + rr.font);
                }
                if (!DRY) td.setValue(v5);
                did = "restyle " + parts5.join(", ");
            } else {
                log("SKIP " + tag + ": unknown op"); skipped++; continue;
            }

            log((DRY ? "WOULD " : "SET   ") + tag + "  " + did +
                (e.reason ? "   (" + e.reason + ")" : ""));
            applied++;
            touched[e.comp] = 1;
        }
        var list = [];
        for (var kk in touched) { if (touched.hasOwnProperty(kk)) list.push(kk); }
        log((DRY ? "WOULD APPLY " : "APPLIED ") + applied + ", SKIPPED " + skipped);
        log("TOUCHED_COMPS " + list.join(" | "));
        // Save whenever this is not a dry run, even if every edit was a NOOP or
        // was skipped as already-applied: AE's save fails on a project that was
        // just opened programmatically after a close, so the working pattern is
        // to run the spec twice - the second run finds the project already open,
        // applies nothing, and it is THAT run which must still save.
        if (!DRY) {
            // Save EXPLICITLY and then PROVE it. The no-argument save() reported
            // "SAVED" on 2026-08-31 while the .aep's mtime never moved: AE wrote
            // its "<name>.<pid>.<tid>.aep" temp, failed to swap it over the
            // original, and deleted it - leaving the edits only in memory. A
            // job's own success line is a claim; the file's timestamp is proof.
            // ...and RETRY it. Observed repeatedly on 2026-08-31: the first
            // save of a freshly-opened project writes the temp and fails to
            // swap it in, while an immediate second save succeeds. So loop
            // until the timestamp actually moves rather than reporting the
            // first attempt's word for it.
            var pf = app.project.file;
            var beforeT = pf ? pf.modified.getTime() : 0;
            var saved = false;
            for (var att = 1; att <= 4 && !saved; att++) {
                try { app.project.save(pf); } catch (eS) { log("save attempt " + att + " threw: " + eS.toString()); }
                var chk = new File(pf.fsName);
                var afterT = chk.exists ? chk.modified.getTime() : 0;
                if (afterT !== beforeT && afterT !== 0) {
                    log("SAVED " + pf.fsName + "  (" + chk.length + " bytes, attempt " + att + ")");
                    saved = true;
                } else {
                    log("save attempt " + att + ": mtime did not move, retrying");
                    $.sleep(2000);
                }
            }
            if (!saved) {
                log("SAVE-FAILED " + pf.fsName + " - mtime never moved across 4 "
                    + "attempts. The edits are still only in memory; do NOT treat "
                    + "this run as done.");
            }
        }
        else { log("not saved"); }
    } catch (eAll) { log("ERROR " + eAll.toString() + " line " + eAll.line); }
    try {
        var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w");
        fo.write(res.join("\n")); fo.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
