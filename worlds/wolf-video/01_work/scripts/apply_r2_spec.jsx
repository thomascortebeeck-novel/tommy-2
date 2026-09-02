// apply_r2_spec.jsx - apply 01_work/r2_edits_spec.json to the delivered
// {LANG}_*.aep files, one language after another, in a single AE session.
//
// Feedback mode: these projects are the DELIVERED cuts and the ONLY legitimate
// source. This script opens them, changes the specific layers the comments
// name, and saves. It never runs build_jobs/run_localize, and it never touches
// a comp that no comment names - the client approved what shipped, so an
// unrequested improvement is a regression they have to re-review.
//
// Entries with op "manual" are SKIPPED and listed in the report: they need
// geometry that only the probe can supply, and guessing is what this pass
// exists to avoid.
//
// Set LANGS below (or leave null for all four). Writes:
//   01_work/apply_r2_spec_out.txt   - what it matched and what it changed
//   01_work/edited_{LANG}.txt       - "Tool|N" per edited comp, for the renderer
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var SRC = REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/";
    var LANGS = ["IT", "RU"];  // pass 3b - the one entry that threw
    var DRY = false;                  // true = report matches, change nothing
    // ONLY: re-run just these entries, as "LANG|comp|frame". Needed because
    // shift / scaleSize / fitLines are NOT idempotent - re-running a whole
    // language to retry one failed entry would move every other layer a second
    // time. Empty array = run everything selected by LANGS.
    // 2026-08-30 pass 2: the 14 comps that were specced but never applied.
    // Three of them (IT TecDoc_3, RU TecDoc_1, NL API Feed_4) DID receive a
    // wrong edit in pass 1 and were pulled from the render list - their
    // re-specs are whole-text setText / boldWord, which overwrite rather than
    // accumulate, so re-running them is safe. Everything else here is virgin.
    // 2026-08-30 pass 2b: the three entries pass 2a did not land.
    // Both Reco Tool_4s refused ("5 wheels, 4 bullets") - a disabled fifth
    // bullet row that alignBullets now skips. FR TecDoc_3's widen bought no
    // lines and only slid the headline right; it is re-specced as
    // restore-box-width + shrink. Everything else in pass 2a is APPLIED and
    // must NOT be re-run: shift and scaleSize accumulate.
    var ONLY = ["IT|API Feed_2|260", "RU|TecDoc_1|200", "RU|TecDoc_4|200"];

    $.evalFile(new File(REPO + "/01_work/scripts/r2_lib.jsx"));

    var res = [];
    function log(s) { res.push(s); }

    function readJSON(path) {
        var f = new File(path);
        f.encoding = "UTF-8";
        f.open("r");
        var s = f.read();
        f.close();
        // ExtendScript has no JSON.parse in older builds; eval is safe here
        // because the file is ours and not user input.
        return eval("(" + s + ")");
    }

    // Find every text layer in a comp (and one level of precomp) whose text
    // contains `needle`. Returns {host, index, layer, where}.
    // CASE-INSENSITIVE on purpose. Many of these layers render ALL CAPS via
    // fontCapsOption while their SOURCE text is mixed case - the outros are
    // literally "tippen Sie hier," and render as "TIPPEN SIE HIER,". Matching
    // the rendered form against the source silently finds nothing, which reads
    // as "the layer is missing" when it is simply spelled differently.
    function findLayers(comp, needle, t) {
        var hits = [];
        var want = String(needle).toLowerCase();
        function scan(host, label, tt) {
            for (var i = 1; i <= host.numLayers; i++) {
                var ly = host.layer(i), tdp = null;
                try { tdp = R2.td(ly); } catch (e) { continue; }
                if (!tdp) continue;
                var txt = String(tdp.value.text).replace(/\x03/g, "\r").toLowerCase();
                if (txt.indexOf(want) >= 0)
                    hits.push({ host: host, index: i, layer: ly, where: label, t: tt });
            }
        }
        scan(comp, "top", t);
        for (var s = 1; s <= comp.numLayers; s++) {
            var sl = comp.layer(s);
            if (!(sl.source instanceof CompItem)) continue;
            var st = t - sl.startTime;
            if (st < 0) st = 0;
            if (st > sl.source.duration - 0.02) st = Math.max(0, sl.source.duration - 0.02);
            scan(sl.source, "precomp:" + sl.source.name, st);
        }
        return hits;
    }

    function doOp(e, comp, t, pad) {
        var op = e.op;
        if (op === "manual") { log(pad + "SKIP (manual): " + (e.note || "")); return false; }
        // A comment that needs NO edit - a duplicate of another note, or one
        // whose target measured correct. Recorded rather than deleted so the
        // pass can still show every comment was accounted for.
        if (op === "noop") { log(pad + "NO ACTION NEEDED: " + (e.why || "")); return false; }
        if (op === "combo") {
            var any = false;
            // Guard against the failure the per-step checks CANNOT see: two
            // steps landing on the SAME layer. Each step matched exactly one
            // layer, so neither "no match" nor "many layers" fired - and the
            // second setText silently replaced what the first had written.
            // On RU TecDoc_1 that deleted half the headline, because both parts
            // of her note live in one unbroken text layer.
            var touched = {};
            for (var i = 0; i < e.steps.length; i++) {
                var st = e.steps[i];
                st.comp = e.comp;
                var sig = st.matchLayerName ? ("N:" + st.matchLayerName)
                                            : ("T:" + String(st.matchContains).toLowerCase());
                if (touched[sig] && (st.op === "setText" || e.steps[i - 1].op === "setText"))
                    log(pad + "WARNING: step " + (i + 1) + " targets the same layer as an earlier " +
                        "step (" + sig + ") and one of them is a setText - the later write will " +
                        "REPLACE the earlier one. Check this is intended.");
                touched[sig] = true;
                log(pad + "step " + (i + 1) + ": " + st.op + " ~ " +
                    (st.matchLayerName ? "layer '" + st.matchLayerName + "'"
                                       : "'" + st.matchContains + "'"));
                if (doOp(st, comp, t, pad + "  ")) any = true;
            }
            return any;
        }
        // alignBullets works on a PRECOMP as a whole rather than on one layer,
        // so it is handled before the per-layer matching below.
        // growSize: make named layers as large as they can be WITHOUT gaining a
        // line, and hold them all to the smallest of those ratios so the set
        // stays one size. This is "increase the font size but keep it one
        // paragraph and inside its box" expressed as a measurement rather than
        // a guessed ratio.
        if (op === "growSize") {
            var gl = [], gr = 1e9;
            for (var gi = 0; gi < e.layers.length; gi++) {
                var gly = R2.layerByName(comp, e.layers[gi]);
                if (!gly) { log(pad + "  NO LAYER NAMED '" + e.layers[gi] + "'  <-- INVESTIGATE"); return false; }
                gl.push(gly);
            }
            for (var gj = 0; gj < gl.length; gj++) {
                var hr = R2.growHeadroom(gl[gj], comp, t, e.maxSize || 90);
                log(pad + "  '" + e.layers[gj] + "': " + hr.size0.toFixed(1) +
                    " could grow to " + (hr.size0 * hr.ratio).toFixed(1) +
                    " (x" + hr.ratio.toFixed(3) + ", " + hr.lines + " line(s))");
                if (hr.ratio < gr) gr = hr.ratio;
            }
            if (gr <= 1.0001) { log(pad + "  no headroom - leaving the size alone"); return false; }
            if (DRY) { log(pad + "  would apply x" + gr.toFixed(3)); return false; }
            for (var gk = 0; gk < gl.length; gk++) {
                R2.scaleSize(gl[gk], gr);
                log(pad + "  '" + e.layers[gk] + "' -> " + R2.td(gl[gk]).value.fontSize.toFixed(1));
            }
            changed = true;
            return true;
        }
        if (op === "alignBullets" || op === "growBullets") {
            var pc = null;
            for (var pi = 1; pi <= comp.numLayers; pi++) {
                var pl = comp.layer(pi);
                if (pl.source instanceof CompItem && pl.source.name.indexOf(e.precompContains) >= 0) {
                    pc = pl.source; break;
                }
            }
            if (!pc) { log(pad + "NO PRECOMP containing '" + e.precompContains + "'  <-- INVESTIGATE"); return false; }
            log(pad + "  precomp '" + pc.name + "'");
            if (DRY) return false;
            if (op === "growBullets")
                return R2.growBullets(pc, e.maxSize || 90, function (s) { log(pad + s); }, e.targetSize);
            return R2.alignBullets(pc, e.maxSize || 80, function (s) { log(pad + s); });
        }
        var hits;
        if (e.matchLayerName) {
            // mattes, shapes and solids carry no text, so a text search cannot
            // see them at all
            var byName = R2.layerByName(comp, e.matchLayerName);
            hits = byName ? [{ host: comp, index: byName.index, layer: byName, where: "top", t: t }] : [];
            if (!hits.length) { log(pad + "NO LAYER NAMED '" + e.matchLayerName + "'  <-- INVESTIGATE"); return false; }
        } else {
            hits = findLayers(comp, e.matchContains, t);
        }
        if (!hits.length) { log(pad + "NO MATCH for '" + e.matchContains + "'  <-- INVESTIGATE"); return false; }
        if (hits.length > 1) log(pad + "note: " + hits.length + " layers match '" + e.matchContains + "'");
        var changed = false;
        for (var h = 0; h < hits.length; h++) {
            var ly = hits[h].layer, host = hits[h].host, tt = hits[h].t;
            var isText = false, before = "", sz0 = 0;
            try { var v0 = R2.td(ly).value; before = R2.canon(v0.text); sz0 = v0.fontSize; isText = true; }
            catch (eT) { before = "(non-text layer)"; }
            var r0 = R2.rectC(ly, host, tt);
            log(pad + "  L" + hits[h].index + " '" + ly.name + "' [" + hits[h].where + "] \"" +
                before.substring(0, 70) + "\"" + (isText ? " size=" + sz0.toFixed(1) : "") +
                "  rect x " + r0.l.toFixed(1) + ".." + r0.r.toFixed(1) +
                " y " + r0.t.toFixed(1) + ".." + r0.b.toFixed(1));
            if (DRY) continue;
            try {
                if (op === "setText") {
                    R2.setText(ly, e.to);
                } else if (op === "scaleSize") {
                    R2.scaleSize(ly, e.ratio);
                } else if (op === "boldWord") {
                    var nb = 0;
                    for (var w = 0; w < e.words.length; w++) {
                        var k = R2.boldWord(ly, e.words[w]);
                        log(pad + "     bold '" + e.words[w] + "' x" + k);
                        nb += k;
                    }
                    if (!nb) { log(pad + "     NOTHING BOLDED  <-- INVESTIGATE"); continue; }
                } else if (op === "boldAll") {
                    R2.boldAll(ly);
                } else if (op === "caps") {
                    R2.setCaps(ly, e.on !== false);
                } else if (op === "fitLines") {
                    var m = R2.modelFor(ly, host, tt, function (s) { log(pad + "   " + s); });
                    log(pad + "     measured " + m.nNow + " line(s) now, target " + e.lines);
                    if (m.suspect) { log(pad + "     REFUSING to fit on a suspect count"); continue; }
                    if (m.nNow <= e.lines) { log(pad + "     already at target - no change"); continue; }
                    var rt = R2.fitToLines(ly, host, tt, m, e.lines, e.minRatio || 0.70,
                                           function (s) { log(pad + "   " + s); });
                    // Sibling text on one frame must stay ONE size. Shrinking a
                    // legend entry on its own leaves it smaller than the entry
                    // directly above it, which reads as a defect even though the
                    // note that caused it was satisfied.
                    if (e.siblings && rt < 1) {
                        for (var sI = 0; sI < e.siblings.length; sI++) {
                            var sib = R2.layerByName(host, e.siblings[sI]);
                            if (!sib) { log(pad + "     sibling '" + e.siblings[sI] + "' NOT FOUND"); continue; }
                            R2.scaleSize(sib, rt);
                            log(pad + "     sibling '" + e.siblings[sI] + "' scaled to match (" +
                                rt.toFixed(3) + ") size=" + R2.td(sib).value.fontSize.toFixed(1));
                        }
                    }
                } else if (op === "setRuns") {
                    var nseg = R2.setRuns(ly, e.segs);
                    log(pad + "     restyled " + nseg + " segment(s)");
                    if (!nseg) { log(pad + "     NOTHING RESTYLED  <-- INVESTIGATE"); continue; }
                } else if (op === "setBoxW") {
                    // Set a box-text width outright. Needed to UNDO a widen that
                    // did not buy back the authored line count: widenToLines
                    // grows the box symmetrically, so a centre-justified block
                    // slides sideways for nothing. Restoring the width first
                    // makes the following fitLines the only change.
                    var wBefore = R2.td(ly).value.boxTextSize[0];
                    R2.setBoxW(ly, e.w, e.keepCentre === true);
                    log(pad + "     boxW " + wBefore.toFixed(1) + " -> " + Number(e.w).toFixed(1));
                    changed = true;
                } else if (op === "setBoxH") {
                    // Box text clips vertically. Any edit that adds a line has
                    // to grow the box or the new line renders as nothing.
                    var hBefore = R2.td(ly).value.boxTextSize[1];
                    R2.setBoxH(ly, e.h);
                    log(pad + "     boxH " + hBefore.toFixed(1) + " -> " + Number(e.h).toFixed(1));
                    changed = true;
                } else if (op === "setBlock") {
                    // Explicit restore to a stated baseline - see R2.setBlock.
                    var bBefore = R2.td(ly).value;
                    var bwas = "size=" + bBefore.fontSize.toFixed(1) +
                               " lead=" + bBefore.leading.toFixed(1) +
                               " box=" + bBefore.boxTextSize[0].toFixed(1) + "x" +
                               bBefore.boxTextSize[1].toFixed(1) +
                               " len=" + String(bBefore.text).length;
                    R2.setBlock(ly, e.block);
                    var bAfter = R2.td(ly).value;
                    log(pad + "     " + bwas);
                    log(pad + "  -> size=" + bAfter.fontSize.toFixed(1) +
                              " lead=" + bAfter.leading.toFixed(1) +
                              " box=" + bAfter.boxTextSize[0].toFixed(1) + "x" +
                              bAfter.boxTextSize[1].toFixed(1) +
                              " len=" + String(bAfter.text).length);
                    changed = true;
                } else if (op === "widenLines") {
                    var m2 = R2.modelFor(ly, host, tt, function (s) { log(pad + "   " + s); });
                    log(pad + "     measured " + m2.nNow + " line(s) now, target " + e.lines);
                    if (m2.suspect) { log(pad + "     REFUSING to widen on a suspect count"); continue; }
                    if (m2.nNow <= e.lines) { log(pad + "     already at target - no change"); continue; }
                    R2.widenToLines(ly, host, tt, m2, e.lines, e.maxRight || 0,
                                    function (s) { log(pad + "   " + s); }, e.keepCentre === true);
                } else if (op === "removeText") {
                    if (!R2.removeText(ly, e.phrase, function (s) { log(pad + "   " + s); })) continue;
                } else if (op === "scaleX") {
                    if (!R2.scaleLayerX(ly, host, tt, e.factor, function (s) { log(pad + "   " + s); })) continue;
                } else if (op === "widenForWord") {
                    R2.widenForWord(ly, host, tt, e.word, e.maxRight || 0,
                                    e.pad, function (s) { log(pad + "   " + s); });
                } else if (op === "centreIn") {
                    if (R2.isMatteRevealed(ly)) { log(pad + "     MATTE-REVEALED - not moving"); continue; }
                    var r = R2.centreOn(ly, host, tt, e.cx, e.cy, function (s) { log(pad + "   " + s); });
                    log(pad + "     now cx=" + r.cx.toFixed(1) + " cy=" + r.cy.toFixed(1));
                } else if (op === "shift") {
                    // Default refusal: moving an alpha-matte-revealed layer
                    // relative to its matte makes lines disappear from the
                    // render, and it has happened here before. An override is
                    // allowed only when the matte's own geometry has been read
                    // and shown to still contain the layer after the move -
                    // `allowMatteMove` must carry that reason in the spec.
                    if (R2.isMatteRevealed(ly) && !e.allowMatteMove) {
                        log(pad + "     MATTE-REVEALED - not moving (set allowMatteMove with a reason to override)");
                        continue;
                    }
                    if (R2.isMatteRevealed(ly) && e.allowMatteMove)
                        log(pad + "     matte-revealed, moving anyway: " + e.allowMatteMove);
                    R2.shift(ly, host, tt, e.dx || 0, e.dy || 0, function (s) { log(pad + "   " + s); });
                } else {
                    log(pad + "     UNKNOWN OP " + op); continue;
                }
                changed = true;
                var r1 = R2.rectC(ly, host, tt);
                if (isText) {
                    var vA = R2.td(ly).value;
                    log(pad + "     -> \"" + R2.canon(vA.text).substring(0, 70) + "\" size=" +
                        vA.fontSize.toFixed(1) + "  rect x " + r1.l.toFixed(1) + ".." + r1.r.toFixed(1) +
                        " y " + r1.t.toFixed(1) + ".." + r1.b.toFixed(1));
                } else {
                    log(pad + "     -> rect x " + r1.l.toFixed(1) + ".." + r1.r.toFixed(1) +
                        " y " + r1.t.toFixed(1) + ".." + r1.b.toFixed(1));
                }
                // If the edit landed in a PRECOMP, it changes every comp that
                // uses it - including comps nobody commented on. That is not
                // hypothetical here: an ENABLE fix in a shared Co-Visits header
                // put a new version on 7 already-approved files. Report the
                // blast radius so the render list and the re-approval cost are
                // both known, instead of discovering it on Frame.io.
                if (host !== comp) {
                    var users = R2.usedBy(host);
                    if (users.length > 1)
                        log(pad + "     SHARED PRECOMP '" + host.name + "' used by " +
                            users.length + " comps: " + users.join(", ") +
                            "  <-- ALL of these change");
                }
            } catch (ex) {
                log(pad + "     EXCEPTION: " + ex.toString());
            }
        }
        return changed;
    }

    try {
        var spec = readJSON(REPO + "/01_work/r2_edits_spec.json");
        // DE first: it is already delivered-and-rendered, and its entries are
        // the misses that frame verification found, so getting them into the
        // same session avoids a second AE startup - the fragile step here.
        var order = LANGS || ["DE", "IT", "RU", "FR", "NL"];
        for (var li = 0; li < order.length; li++) {
            var L = order[li];
            if (!spec[L]) continue;
            log("\n\n==================== " + L + " ====================");
            try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC) {}
            var want = L + "_WL_AMF_2026_360 Tree_Connect pillar.aep";
            var pf = new File(SRC + want);
            if (!pf.exists) { log("AEP NOT FOUND: " + want); continue; }
            app.open(pf);
            var P = L + "_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_";
            var edited = {}, nchg = 0;

            for (var i = 0; i < spec[L].length; i++) {
                var e = spec[L][i];
                if (ONLY.length) {
                    var key = L + "|" + e.comp + "|" + e.frame, want = false;
                    for (var z = 0; z < ONLY.length; z++) if (ONLY[z] === key) want = true;
                    if (!want) continue;
                }
                var comp = R2.findComp(P + e.comp);
                log("\n---- " + L + " " + e.comp + " @f" + e.frame + "  [" + e.op + "]");
                log("     comment: " + String(e.comment).replace(/\r?\n/g, " | ").substring(0, 150));
                if (!comp) { log("     COMP NOT FOUND"); continue; }
                var t = Math.min(e.frame / comp.frameRate, comp.duration - 0.02);
                comp.time = t;
                if (doOp(e, comp, t, "     ")) { edited[e.comp] = 1; nchg++; }
            }

            if (!DRY && nchg) {
                app.project.save();
                log("\nSAVED " + want + "  (" + nchg + " edits)");
            } else {
                log("\nNOT SAVED (dry=" + DRY + ", edits=" + nchg + ")");
            }

            // manifest for the renderer: only comps actually edited
            var lines = [];
            for (var c in edited) {
                var mm = String(c).match(/^(.*)_(\d+)$/);
                if (mm) lines.push(mm[1] + "|" + mm[2]);
            }
            // A targeted re-run must ADD to the manifest, never replace it -
            // otherwise retrying one entry would drop every comp edited in the
            // earlier pass out of the render list, and those fixes would never
            // reach a frame.
            var mfPath = REPO + "/01_work/edited_" + L + ".txt";
            if (ONLY.length) {
                var old = new File(mfPath);
                if (old.exists) {
                    old.encoding = "UTF-8"; old.open("r");
                    var prev = old.read().split("\n"); old.close();
                    for (var pI = 0; pI < prev.length; pI++) {
                        var pv = prev[pI].replace(/[\r\s]+$/, "");
                        if (!pv) continue;
                        var dup = false;
                        for (var qI = 0; qI < lines.length; qI++) if (lines[qI] === pv) dup = true;
                        if (!dup) lines.push(pv);
                    }
                }
            }
            lines.sort();
            var mf = new File(mfPath);
            mf.encoding = "UTF-8"; mf.open("w");
            mf.write(lines.join("\n") + (lines.length ? "\n" : ""));
            mf.close();
            log("manifest edited_" + L + ".txt: " + lines.length + " comps");
        }
        try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC2) {}
        log("\nAPPLY-OK");
    } catch (e) {
        log("EXCEPTION: " + e.toString() + " @line " + (e.line || "?"));
    }
    var fo = new File(REPO + "/01_work/apply_r2_spec_out.txt");
    fo.encoding = "UTF-8"; fo.open("w"); fo.write(res.join("\n")); fo.close();
    var d = new File(REPO + "/01_work/apply_r2_spec_out.txt.done");
    d.open("w"); d.write("done"); d.close();
})();
