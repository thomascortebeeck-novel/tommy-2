// ae_rebuild_outline_headings.jsx — re-letter the designer's OUTLINED headings
// in the target language, keeping the mechanism the master uses.
//
// WHY THIS EXISTS.  Some headings are not text at all: the designer ran
// Layer > Create > "Create Masks from Text", which leaves a white solid
// carrying ONE MASK PER GLYPH (mask names are the letters), and then stroked
// those paths -- Stroke (purple, End animated 0 -> 100 = the 2 s draw-on),
// Glow, Fill.  The editable text layer was switched off or never kept.  So
// setting text changes nothing on screen, and simply REVEALING the hidden
// text layer would fix the language while destroying the look (plain white
// type instead of purple outline, and no draw-on).
//
// So the heading is rebuilt the way it was built: put the fitted translation
// on a text layer at the master's own measured position, run the designer's
// own command on it, and move the master's effect stack -- keyframes and all
// -- onto the result.  Same mechanism, different words.
//
// PROVEN BEFORE BUILDING (13 Aug, scripts/ae_probe_outline_match.jsx):
// rebuilding "PROPER ELECTRICAL CHARACTERISTICS" as Geogrotesque-SmBdIt
// 160/160 reproduces the master's geometry to 42 masks / 609 vertices --
// identical counts -- with top and height EXACT and the left edge 0.32 px
// out.
//
// MUST RUN WITH UI.  executeCommand("Create Masks from Text") kills a -noui
// session and does nothing unless the comp is the active viewer item.
//
// Env: AE_REBUILD_PROJECT   the language .aep produced by apply   (required)
//      AE_REBUILD_REPORT    report path
//      AE_REBUILD_EN        "1" = rebuild with the ENGLISH wording (the
//                           round-trip proof: output must equal the master)
// Saves <project>__rebuild.aep; the caller swaps it in (rule 1).

var SCRIPT_DIR = new File($.fileName).parent;
var BASE = SCRIPT_DIR.parent;
var PROJ = $.getenv("AE_REBUILD_PROJECT");
var EN_MODE = ($.getenv("AE_REBUILD_EN") === "1");
var REPORT = new File($.getenv("AE_REBUILD_REPORT") ||
                      (BASE.fsName + "/ae-work/apply/_rebuild_report.txt"));

// The language being built.  Taken from the project file name the apply
// produced (`<project>_<LANG>.aep`), overridable for odd call sites.
var LANG = ($.getenv("AE_REBUILD_LANG") || "").toUpperCase();
if (!LANG) {
    var mL = /_([A-Z]{2})(?:__rebuild)?\.aep$/i.exec(String(PROJ));
    if (mL) LANG = mL[1].toUpperCase();
}

var rep = [];
function L(s) { rep.push(s); }

// ---- the copy sidecar (13 Aug) --------------------------------------------
// Three headings have NO editable text layer anywhere in the project, so the
// pool search below finds nothing and the rebuild correctly refuses rather
// than re-drawing the master's English.  The apply path cannot help: it
// addresses layers by index and cannot CREATE one.  This rebuild is the only
// place that makes text layers, so it is the only place that copy can enter
// the project -- it arrives verified, per DELIVERABLE COMP, in
// run-logs/outline_heading_copy.json.
//
// Keyed by (title_precomp, deliverable_comp) on purpose: CH_E-PULSE_5_TITLE
// and _6_TITLE each exist TWICE under one name, and the two products' decks
// give different words (NL EIGENSCHAPPEN vs KENMERKEN).  The precomp name
// alone is not an identity.
//
// `client_asks` is deliberately NOT read: EN_CH_E-PULSE MULTI E-ATF FLUID_9's
// master says SMOOTH FRICTION PERFORMANCE while the deck says FRICTION
// PERFORMANCE, and that heading must keep refusing until the client rules,
// rather than silently dropping SMOOTH.
function loadHeadingCopy() {
    try {
        var f = new File(BASE.fsName + "/run-logs/outline_heading_copy.json");
        if (!f.exists) return [];
        f.encoding = "UTF-8"; f.open("r");
        var body = f.read(); f.close();
        var d = eval("(" + body + ")");     // our own generated JSON, no code
        return (d && d.headings) ? d.headings : [];
    } catch (e) { return []; }
}
var HEAD_COPY = loadHeadingCopy();
// Find the sidecar row for this title precomp AS EMBEDDED IN one of these
// deliverable comps.  Returns null when the pair is unknown.
// Returns { row: <heading>, conflict: "" } or { row: null, conflict: "<why>" }.
//
// One instance of a title precomp can be embedded in TWO deliverable comps --
// the AE probe found exactly that for CH_E-PULSE_5_TITLE (id 7403 sits inside
// BOTH LC COOLANT_5 and MULTI E-ATF FLUID_5, while a second, orphaned copy
// id 8293 is embedded nowhere).  One piece of artwork cannot show two
// different strings, and in NL the two products' decks really do differ
// (KENMERKEN vs EIGENSCHAPPEN).  Where the rows disagree the rebuild must
// REFUSE and name the conflict, never pick one and hope.
function sidecarFor(precompName, parentNames) {
    var hits = [];
    for (var i = 0; i < HEAD_COPY.length; i++) {
        var h = HEAD_COPY[i];
        if (String(h.title_precomp) !== String(precompName)) continue;
        for (var p = 0; p < parentNames.length; p++)
            if (String(h.deliverable_comp) === String(parentNames[p])) {
                hits.push(h); break;
            }
    }
    if (!hits.length) return { row: null, conflict: "" };
    if (hits.length > 1 && LANG) {
        var first = String((hits[0].translations || {})[LANG] || "");
        for (var k = 1; k < hits.length; k++) {
            var other = String((hits[k].translations || {})[LANG] || "");
            if (other !== first)
                return { row: null, conflict:
                    "one shared title precomp serves " + hits.length +
                    " products whose " + LANG + " copy differs (" +
                    hits[0].deliverable_comp + ": " + first + "  vs  " +
                    hits[k].deliverable_comp + ": " + other + ")" };
        }
    }
    return { row: hits[0], conflict: "" };
}
// Every ENGLISH string this heading family is known to use.  The artwork's own
// words are one of them, but not the only one: LC COOLANT_6's hidden text
// layer carries "SUPERIOR CORROSION PROTECTION" (the sibling product's
// heading, left there by an inferred binding) while its artwork spells
// "GREAT CORROSION PROTECTION".  The old "is it still English?" test compared
// only against the artwork, so in NL that layer passed as a translation and
// the heading rebuilt in ENGLISH -- an R9.1 defect produced by the fix for a
// different one.
function enStringsFor(precompName) {
    var out = [];
    for (var i = 0; i < HEAD_COPY.length; i++)
        if (String(HEAD_COPY[i].title_precomp) === String(precompName) &&
            HEAD_COPY[i].en_heading)
            out.push(norm(HEAD_COPY[i].en_heading));
    return out;
}
// Break a translation over the same number of rows the master's artwork uses,
// at word boundaries, proportionally by length.  The bound headings get their
// rows from box-text wrapping; a sidecar string has no box, so without this a
// three-line heading rebuilds as one very long line.
// Each break lands at the word gap CLOSEST to its proportional ideal, the same
// rule forceRows() uses in the apply.  Taking the first gap PAST the ideal
// instead makes the early lines long and the later ones stubs -- it turned
// "PROTEZIONE SUPERIORE CONTRO LA CORROSIONE" into 20 / 6 / 13 characters,
// and the fit below then halved the type to make that first line fit.
function splitProportional(s, n) {
    var t = String(s).replace(/^\s+|\s+$/g, "");
    var w = t.split(/\s+/);
    if (n <= 1 || w.length <= 1) return t;
    if (w.length < n) n = w.length;
    var cum = [], total = 0, i;
    for (i = 0; i < w.length; i++) {
        total += w[i].length + (i ? 1 : 0);
        cum.push(total);
    }
    var cuts = [], prev = -1;
    for (var k = 1; k < n; k++) {
        var ideal = total * k / n, best = -1, bd = 1e9;
        for (i = prev + 1; i <= w.length - 1 - (n - k); i++) {
            var d = Math.abs(cum[i] - ideal);
            if (d < bd) { bd = d; best = i; }
        }
        if (best < 0) break;
        cuts.push(best); prev = best;
    }
    var out = [], start = 0;
    for (k = 0; k < cuts.length; k++) {
        out.push(w.slice(start, cuts[k] + 1).join(" "));
        start = cuts[k] + 1;
    }
    out.push(w.slice(start).join(" "));
    return out.join("\r");
}
function flush() {
    REPORT.parent.create();
    REPORT.encoding = "UTF-8";
    REPORT.open("w"); REPORT.write(rep.join("\n")); REPORT.close();
}
function norm(s) {
    return String(s).replace(/[\x03\r\n]/g, " ").replace(/\s+/g, " ")
                    .replace(/^\s+|\s+$/g, "").toUpperCase();
}
function stripOutlines(s) {
    return String(s).replace(/\s*\d*\s*Outlines?\s*\d*\s*$/i, "");
}
// How many closed contours does this word draw?  A mask per glyph plus one
// per counter, which is what "Create Masks from Text" produces -- so the
// designer's per-line mask counts identify which words each solid holds.
// Latin caps only; unknown characters count as one.
var CONTOURS = { A: 2, B: 3, D: 2, O: 2, P: 2, Q: 2, R: 2, 0: 2, 4: 2,
                 6: 2, 8: 3, 9: 2 };
function countContours(w) {
    var n = 0, s = String(w).toUpperCase();
    for (var i = 0; i < s.length; i++) {
        var ch = s.charAt(i);
        if (ch === " ") continue;
        n += CONTOURS[ch] || 1;
    }
    return n;
}
function isOutlineArt(ly) {
    try {
        if (ly instanceof TextLayer) return false;
        var mg = ly.property("ADBE Mask Parade"), n = mg.numProperties;
        if (n < 4) return false;
        var letters = 0;
        for (var m = 1; m <= n; m++)
            if (String(mg.property(m).name).length <= 2) letters++;
        return letters >= n * 0.5;
    } catch (e) { return false; }
}
// DOES THIS SOLID PUT INK ON THE SCREEN?  (13 Aug, the FLUID_9 ruling.)
// `enabled` is not the only way the designer switches a row off.  The two
// CH_E-PULSE_9_TITLE comps are byte-identical artwork -- three solids,
// SMOOTH(8 masks) / FRICTION(10) / PERFORMANCE(16), all enabled, all with
// Stroke End = 1 -- and the ONLY difference is that in the MULTI E-ATF
// FLUID copy (comp id 8428) the SMOOTH solid carries a static OPACITY OF 0,
// and its parent layer is shifted 160 px (one row of leading) up to close
// the hole.  So the client's export shows FRICTION / PERFORMANCE on two
// rows there and SMOOTH / FRICTION / PERFORMANCE on three in LC COOLANT_9
// (delivery/_reports/audit_champion/pair_EPULSE_9_headings.png), while the
// LAYER NAME reads "SMOOTH FRICTION PERFORMANCE Outlines" in BOTH -- the
// exact trap R9.7 names.  Counting an opacity-0 solid as a row rebuilds the
// heading over 3 rows and re-draws a word the master does not show (R9.1
// in reverse).  An ANIMATED opacity is a different thing entirely -- the
// orphan _5 copy (id 8293) blinks 100/0/100/100 -- so only a static zero
// counts as "not drawn"; a keyed property is left alone.
function drawsInk(ly) {
    try {
        var op = ly.property("ADBE Transform Group").property("ADBE Opacity");
        if (op.numKeys > 0) return true;            // animated: it does appear
        return Number(op.value) > 0;
    } catch (e) { return true; }
}
// Union of every mask vertex, in the layer's own comp space, at time t.
function maskBounds(ly, t) {
    var b = { l: 1e9, t: 1e9, r: -1e9, b2: -1e9, n: 0, pts: 0 };
    try {
        var mg = ly.property("ADBE Mask Parade");
        for (var m = 1; m <= mg.numProperties; m++) {
            var sh = mg.property(m).property("ADBE Mask Shape").valueAtTime(t, false);
            var v = sh.vertices;
            b.n++;
            for (var i = 0; i < v.length; i++) {
                b.pts++;
                var p = ly.sourcePointToComp([v[i][0], v[i][1]]);
                if (p[0] < b.l) b.l = p[0];
                if (p[0] > b.r) b.r = p[0];
                if (p[1] < b.t) b.t = p[1];
                if (p[1] > b.b2) b.b2 = p[1];
            }
        }
    } catch (e) {}
    return b;
}
// Copy one property's static value or its full keyframe set.
function copyProp(src, dst) {
    try {
        if (src.numKeys > 0) {
            for (var k = 1; k <= src.numKeys; k++) {
                dst.setValueAtTime(src.keyTime(k), src.keyValue(k));
            }
            for (var k2 = 1; k2 <= dst.numKeys; k2++) {
                try {
                    dst.setInterpolationTypeAtKey(k2,
                        src.keyInInterpolationType(k2),
                        src.keyOutInterpolationType(k2));
                } catch (eI) {}
            }
        } else if (src.canSetExpression && src.expression) {
            dst.expression = src.expression;
        } else {
            dst.setValue(src.value);
        }
    } catch (e) {}
}
function copyGroup(sg, dg, depth) {
    if (depth > 4) return;
    for (var i = 1; i <= sg.numProperties; i++) {
        var sp = sg.property(i), dp = null;
        try { dp = dg.property(sp.matchName); } catch (e1) {}
        if (!dp) { try { dp = dg.property(sp.name); } catch (e2) {} }
        if (!dp) continue;
        if (sp.propertyType === PropertyType.PROPERTY) {
            if (dp.canSetExpression || dp.setValue) copyProp(sp, dp);
        } else {
            copyGroup(sp, dp, depth + 1);
        }
    }
}
// Move the master solid's whole look onto the rebuilt outline layer.
function copyEffects(from, to) {
    var n = 0;
    try {
        var sf = from.property("ADBE Effect Parade");
        var df = to.property("ADBE Effect Parade");
        for (var i = 1; i <= sf.numProperties; i++) {
            var se = sf.property(i);
            var de = df.addProperty(se.matchName);
            try { de.name = se.name; } catch (eN) {}
            copyGroup(se, de, 0);
            try { de.enabled = se.enabled; } catch (eE) {}
            n++;
        }
    } catch (e) { L("      ! effect copy: " + e.toString()); }
    return n;
}
function copyTransform(from, to) {
    var names = ["ADBE Anchor Point", "ADBE Position", "ADBE Scale",
                 "ADBE Rotate Z", "ADBE Opacity"];
    var sg = from.property("ADBE Transform Group");
    var dg = to.property("ADBE Transform Group");
    for (var i = 0; i < names.length; i++) {
        try {
            var sp = sg.property(names[i]);
            if (sp && sp.numKeys > 0) copyProp(sp, dg.property(names[i]));
        } catch (e) {}
    }
}

var report_rows = [];
app.beginSuppressDialogs();
var proj = null;
try {
    proj = app.open(new File(PROJ));
    L("REBUILD " + PROJ + (EN_MODE ? "   [EN round-trip mode]" : ""));

    // ---- index: every comp, and who embeds it ---------------------------
    var comps = [];
    for (var i = 1; i <= proj.numItems; i++)
        if (proj.item(i) instanceof CompItem) comps.push(proj.item(i));

    // KEYED BY ITEM ID, NEVER BY NAME (13 Aug).  The E-PULSE project holds TWO
    // comps called "CH_E-PULSE_6_TITLE" -- one inside LC COOLANT_6, one inside
    // MULTI E-ATF FLUID_6 -- and the same for _5_TITLE.  A name key merges
    // their parent pools, so the copy search for FLUID_6 could pick up LC
    // COOLANT_6's hidden text layer: IT would have painted "OTTIMA PROTEZIONE"
    // onto artwork whose master reads "SUPERIOR CORROSION PROTECTION", FR
    // "BONNE" for "SUPÉRIEURE".  item.id is unique and persistent, so the two
    // precomps stay two precomps.
    var parentsOf = {};            // comp id -> [ {comp, layer} ]
    for (var c = 0; c < comps.length; c++) {
        for (var li = 1; li <= comps[c].numLayers; li++) {
            var lay = comps[c].layer(li);
            var src = null;
            try { src = lay.source; } catch (eS) {}
            if (src instanceof CompItem) {
                if (!parentsOf[src.id]) parentsOf[src.id] = [];
                parentsOf[src.id].push({ comp: comps[c], layer: lay });
            }
        }
    }

    // ---- the work list: comps holding outline artwork --------------------
    var targets = [];
    for (var c2 = 0; c2 < comps.length; c2++) {
        var T = comps[c2], solids = [], hidden = 0;
        for (var lj = 1; lj <= T.numLayers; lj++) {
            var Ly = T.layer(lj);
            if (!Ly.enabled) continue;
            if (!isOutlineArt(Ly)) continue;
            if (!drawsInk(Ly)) { hidden++; continue; }   // opacity 0 = not a row
            solids.push(Ly);
        }
        if (hidden)
            L("  " + T.name + " [id " + T.id + "]: " + hidden +
              " outline solid(s) held at opacity 0 -- not rows, not rebuilt");
        if (solids.length) targets.push({ comp: T, solids: solids });
    }
    L("  outline-art comps: " + targets.length);

    for (var tI = 0; tI < targets.length; tI++) {
        var T = targets[tI].comp, solids = targets[tI].solids;
        // union bounds and per-line bounds of the ENGLISH artwork, TOP DOWN
        // (layer order is not reading order -- the same lesson as pass C)
        var uni = { l: 1e9, t: 1e9, r: -1e9, b: -1e9 }, perLine = [];
        for (var s1 = 0; s1 < solids.length; s1++) {
            var mb = maskBounds(solids[s1], 0);
            perLine.push({ ly: solids[s1], b: mb });
            if (mb.l < uni.l) uni.l = mb.l;
            if (mb.t < uni.t) uni.t = mb.t;
            if (mb.r > uni.r) uni.r = mb.r;
            if (mb.b2 > uni.b) uni.b = mb.b2;
        }
        perLine.sort(function (a, b) { return a.b.t - b.b.t; });
        // Two naming conventions, both from the same command: every solid
        // named after the WHOLE heading (one outline pass per line, e.g.
        // "MATERIAL COMPATIBILITY Outlines" twice), or each named after its
        // OWN line ("Great" / "CORROSION" / "PROTECTION").  Distinguish by
        // whether the names agree; when they differ, top-to-bottom order IS
        // the reading order, so the lines join in that order.
        var names = [], allSame = true;
        for (var s0 = 0; s0 < perLine.length; s0++) {
            names.push(norm(stripOutlines(perLine[s0].ly.name)));
            if (names[s0] !== names[0]) allSame = false;
        }
        var words = allSame ? names[0] : names.join("\r");
        var perLineNames = !allSame;
        L("  " + T.name + "  solids=" + solids.length + "  words='" +
          words.substr(0, 40) + "'  EN box " + uni.l.toFixed(1) + "," +
          uni.t.toFixed(1) + " " + (uni.r - uni.l).toFixed(1) + "x" +
          (uni.b - uni.t).toFixed(1));

        // ---- where is the translated copy? -------------------------------
        // The apply already wrote the fitted translation into the hidden text
        // layer that the designer left behind in the EMBEDDING comp (or in
        // this comp).  That layer is the copy source AND the style source.
        var srcTxt = null, srcLayer = null, hostName = "", fromSidecar = false;
        var pool = [];
        for (var lk = 1; lk <= T.numLayers; lk++) pool.push({ c: T, l: T.layer(lk) });
        var par = parentsOf[T.id] || [];
        var parentNames = [];
        for (var pn = 0; pn < par.length; pn++) parentNames.push(par[pn].comp.name);
        L("      embedded in: " + (parentNames.join(", ") || "(nothing)") +
          "   [comp id " + T.id + "]");
        for (var pp = 0; pp < par.length; pp++)
            for (var lm = 1; lm <= par[pp].comp.numLayers; lm++)
                pool.push({ c: par[pp].comp, l: par[pp].comp.layer(lm) });
        // MATCH BY POSITION, NEVER BY NAME.  After Effects renames a text
        // layer to its own content, so once the apply has written the
        // translation the layer is called "PROTEZIONE SUPERIORE..." and a
        // name match finds only the English scratch layers the designer left
        // behind -- which is how the first Italian run rebuilt a whole
        // heading as the single word "Great" and another as English.
        // The honest key is geometry: the designer's editable copy sits
        // exactly where the artwork paints.
        var flatWords = words.replace(/\r/g, " ");
        var enKnown = enStringsFor(T.name);
        enKnown.push(flatWords);
        var best = -1;
        for (var q = 0; q < pool.length; q++) {
            var cand = pool[q].l;
            if (!(cand instanceof TextLayer)) continue;
            if (cand.enabled) continue;          // the live copy is not it
            var cr = null;
            try { cr = cand.sourceRectAtTime(0, false); } catch (eCr) { continue; }
            var cl = 0, ct = 0;
            try {
                var cp = cand.sourcePointToComp([cr.left, cr.top]);
                cl = cp[0]; ct = cp[1];
            } catch (eCp) { continue; }
            if (Math.abs(cl - uni.l) > 60 || Math.abs(ct - uni.t) > 60) continue;
            var ctxt = "";
            try {
                var cpp = cand.property("Source Text");
                ctxt = String(((cpp.numKeys > 0) ? cpp.keyValue(1) : cpp.value).text);
            } catch (eCt) {}
            if (!ctxt) continue;
            // Still English?  Then this heading has no translation bound and
            // rebuilding it would only re-draw the master's own words.  The
            // test is against every English string this heading family uses,
            // not just this comp's artwork -- see enStringsFor().
            if (!EN_MODE) {
                var isEn = false;
                for (var ke = 0; ke < enKnown.length; ke++)
                    if (norm(ctxt) === enKnown[ke]) isEn = true;
                if (isEn) continue;
            }
            // a layer in the EMBEDDING comp is the one the apply addresses;
            // a leftover inside the title precomp is scratch
            var score = (pool[q].c !== T) ? 100 : 0;
            score -= Math.abs(cl - uni.l) + Math.abs(ct - uni.t);
            if (score > best) {
                best = score; srcLayer = cand; hostName = pool[q].c.name;
            }
        }
        // THE SIDECAR IS THE COPY AUTHORITY WHERE IT SPEAKS.  It is keyed by
        // (title precomp, deliverable comp, language) and its four rows were
        // verified against the client's own EN master frames, so where it has
        // a row for THIS heading in THIS product it wins over whatever layer
        // the geometry search found.  That is not belt and braces: in NL the
        // layer sitting at LC COOLANT_6's heading position holds the sibling
        // product's ENGLISH wording, and the only other candidate is the
        // designer's one-word scratch layer "Great" -- take either and the
        // video ships English or a fragment.  A bound layer still supplies
        // the STYLE (it carries the apply's fitted size and box).
        var side = null, sideTxt = "";
        if (!EN_MODE) {
            var sc = sidecarFor(T.name, parentNames);
            if (sc.conflict) {
                L("      SKIP " + sc.conflict);
                report_rows.push("REBUILD-SKIP|" + T.name +
                                 "|shared precomp, conflicting copy|" +
                                 sc.conflict);
                continue;
            }
            side = sc.row;
            if (side && side.translations && LANG && side.translations[LANG]) {
                fromSidecar = true;
                sideTxt = String(side.translations[LANG]);
                hostName = "outline_heading_copy.json :: " + side.deliverable_comp;
            } else if (side && !srcLayer) {
                L("      SKIP sidecar row found for " + side.deliverable_comp +
                  " but no " + (LANG || "(unknown language)") + " translation");
                side = null;
            }
        }
        if (!srcLayer && !fromSidecar && !EN_MODE) {
            L("      SKIP no editable copy for this heading anywhere -- the " +
              "importer must bind it first (needs a text layer + workbook row)");
            report_rows.push("REBUILD-SKIP|" + T.name + "|no bound copy|" + words);
            continue;
        }
        // Styling travels as PLAIN VALUES, never as a TextDocument reference:
        // a TextDocument read from a layer that is later removed goes stale
        // and every assignment off it fails silently -- which is exactly how
        // the first _5_TITLE round-trip came back at the default face, one
        // line, 944 vertices against the master's 609.
        var st = null;
        if (srcLayer) {
            try {
                var sp0 = srcLayer.property("Source Text");
                var td0 = (sp0.numKeys > 0) ? sp0.keyValue(1) : sp0.value;
                srcTxt = String(td0.text);
                st = { font: td0.font, size: td0.fontSize,
                       tracking: td0.tracking, autoLeading: td0.autoLeading,
                       leading: td0.autoLeading ? null : td0.leading,
                       caps: td0.fontCapsOption,
                       // The fitted translation is BOX text and gets its line
                       // breaks from soft wrapping, not from characters.  A
                       // point-text rebuild put "OTTIMA PROTEZIONE CONTRO LA
                       // CORROSIONE" on one 2000 px line; the box has to come
                       // with the copy.
                       boxText: td0.boxText,
                       boxSize: td0.boxText ? td0.boxTextSize : null };
            } catch (eT) {}
        }
        if (!st) {
            // No editable copy: fall back to the parameters the match probe
            // PROVED against this very artwork (Geogrotesque-SmBdIt 160/160
            // reproduced the master's geometry to identical contour and
            // vertex counts).  Russian cannot use them -- neither Geogrotesque
            // nor Titillium has Cyrillic (R3), and an unavailable face does
            // not throw, it silently renders Times New Roman.
            var defFont = $.getenv("AE_REBUILD_FONT") ||
                          ((LANG === "RU") ? "NotoSans-SemiBoldItalic"
                                           : "Geogrotesque-SmBdIt");
            st = { font: defFont,
                   size: parseFloat($.getenv("AE_REBUILD_SIZE") || "160"),
                   tracking: parseFloat($.getenv("AE_REBUILD_TRACK") || "0"),
                   autoLeading: false,
                   leading: parseFloat($.getenv("AE_REBUILD_LEADING") || "160"),
                   caps: null, boxText: false, boxSize: null };
            if (fromSidecar) {
                // Verified copy, broken over the same number of rows the
                // master's artwork draws (one solid per line).  Only here:
                // with no bound layer there is no text box to wrap it.
                srcTxt = splitProportional(sideTxt, solids.length);
                L("      copy from the sidecar (" + LANG + "), split over " +
                  solids.length + " row(s): " + srcTxt.replace(/\r/g, " / "));
            } else {
                srcTxt = words;
                hostName = "(measured defaults)";
            }
        } else if (fromSidecar) {
            // A bound layer supplied the STYLE; the words come from the
            // sidecar.  They are pre-broken at word boundaries and set as
            // POINT text rather than left to the layer's box: soft wrapping a
            // 19-character compound inside the master's box split
            // "CORROSIEBESCHERMING" as "CORROSIEBESCHER / MING" in NL, and R4
            // forbids a broken word in any language.  Rows are the artwork's
            // own row count, so the rebuilt heading keeps the EN design.
            if (norm(srcTxt) !== norm(sideTxt))
                L("      copy OVERRIDE from the sidecar (" + LANG + "): '" +
                  String(srcTxt).replace(/[\r\x03]/g, " / ").substr(0, 40) +
                  "' -> '" + sideTxt.substr(0, 40) + "'");
            srcTxt = splitProportional(sideTxt, solids.length);
            st.boxText = false; st.boxSize = null;
        }
        if (!srcTxt) {
            L("      SKIP copy layer unreadable");
            report_rows.push("REBUILD-SKIP|" + T.name + "|unreadable copy|" + words);
            continue;
        }
        if (EN_MODE) srcTxt = words;          // round-trip proof
        L("      copy from '" + hostName + "' :: " + srcTxt.substr(0, 50).replace(/[\r\x03]/g, " / "));

        // ---- the rebuilt text layer, inside the artwork's own comp -------
        // The English artwork is one solid per LINE, so the round-trip must
        // break the recovered words the same way -- the per-glyph contour
        // counts say which words each solid holds (PROPER = 11 contours,
        // ELECTRICAL = 12, CHARACTERISTICS = 19).
        if (EN_MODE && solids.length > 1 && srcTxt.indexOf("\r") < 0 &&
            srcTxt.indexOf("\x03") < 0) {
            var ws = srcTxt.split(/\s+/), out2 = [], wi = 0;
            for (var sl = 0; sl < solids.length && wi < ws.length; sl++) {
                var want = perLine[sl].b.n, got = 0, take = [];
                // greedy: add words until this line's contour count is met
                while (wi < ws.length && got < want) {
                    take.push(ws[wi]);
                    got += countContours(ws[wi]);
                    wi++;
                }
                out2.push(take.join(" "));
            }
            while (wi < ws.length) out2[out2.length - 1] += " " + ws[wi++];
            srcTxt = out2.join("\r");
        }
        var lines = srcTxt.replace(/\x03/g, "\r").split(/\r|\n/);
        var clean = [];
        for (var z = 0; z < lines.length; z++)
            if (String(lines[z]).replace(/^\s+|\s+$/g, "")) clean.push(lines[z]);
        var text = clean.join("\r");

        T.openInViewer();
        var styleErr = "";
        // One place that knows how to build the heading's text layer, so the
        // corrective pass can build an identical one with different spacing.
        function buildText(trackArr) {
            var lay = (st.boxText && st.boxSize)
                    ? T.layers.addBoxText(st.boxSize)
                    : T.layers.addText(text);
            var pp = lay.property("Source Text"), td = pp.value;
            td.text = text;
            try { td.font = st.font; } catch (e1) { styleErr += "font "; }
            try { td.fontSize = st.size; } catch (e2) { styleErr += "size "; }
            try { td.tracking = st.tracking || 0; } catch (e3) { styleErr += "track "; }
            try {
                td.autoLeading = st.autoLeading;
                if (!st.autoLeading && st.leading) td.leading = st.leading;
            } catch (e4) { styleErr += "lead "; }
            td.applyFill = true;
            td.fillColor = [1, 1, 1];         // the master's solid is white;
            td.applyStroke = false;           // colour comes from the Fill FX
            td.justification = ParagraphJustification.LEFT_JUSTIFY;
            pp.setValue(td);
            try {
                var tdc = pp.value;
                tdc.characterRange(0, text.length).fontCapsOption =
                    (st.caps !== null) ? st.caps : FontCapsOption.FONT_ALL_CAPS;
                pp.setValue(tdc);
            } catch (e5) { styleErr += "caps "; }
            if (trackArr) {
                try {
                    var tdt = pp.value, off = 0;
                    for (var lt = 0; lt < clean.length; lt++) {
                        var len2 = String(clean[lt]).length;
                        if (len2 > 0)
                            tdt.characterRange(off, off + len2).tracking =
                                Math.round(trackArr[lt]);
                        off += len2 + 1;      // the \r between lines
                    }
                    pp.setValue(tdt);
                } catch (eTk2) { L("      ! tracking: " + eTk2.toString()); }
            }
            return lay;
        }
        var tl = buildText(null);
        var pT = tl.property("Source Text");
        // Never trust the assignment: read the styling back off the layer.
        var chk = pT.value;
        L("      style: font=" + chk.font + " size=" + chk.fontSize +
          " lead=" + (chk.autoLeading ? "auto" : chk.leading) +
          " track=" + chk.tracking + (styleErr ? "  ERRORS: " + styleErr : ""));
        if (String(chk.font) !== String(st.font)) {
            L("      FAIL styling did not stick (wanted " + st.font + ")");
            report_rows.push("REBUILD-FAIL|" + T.name + "|style not applied|" + words);
            try { tl.remove(); } catch (eRm) {}
            continue;
        }

        // Sidecar copy never went through the apply's fit contract -- there was
        // no text layer for it to run on.  So it is fitted here, against the
        // only reference this heading has: the span the master's own artwork
        // occupies.  Without it a longer translation (RU is 12-18% wider than
        // Latin before word expansion) would rebuild past the artwork and, on
        // these full-width headings, past the frame -- exactly what R9.3 says
        // must never happen.
        // ---- R9.3 on the rebuild path: never off the DELIVERABLE's frame ---
        // The rebuild bypasses the apply's fit contract entirely -- it builds
        // its own text layer -- so the frame rule has to be re-stated here.
        // And it has to be measured in the ROOT comp: the heading lives in a
        // title PRECOMP, and the first version of this check compared a
        // precomp-space width against the precomp's own width.  It passed,
        // and NL FLUID_6 rendered "CORROSIEBESCHERMIN|G" with the G cut off
        // at 1920 -- the precomp is placed into the deliverable with a scale,
        // so precomp space is not frame space.  Chain the point outward
        // through every embedding layer, exactly as ae_qc_zones.jsx does.
        // Same alignment placeBlock() does, needed BEFORE the frame test so
        // the edge is measured where the block will actually sit.
        function placeBlockEarly() {
            try {
                var rr = tl.sourceRectAtTime(0, false);
                var pos = tl.property("Transform").property("Position").value;
                tl.property("Transform").property("Position").setValue(
                    [pos[0] + (uni.l - (pos[0] + rr.left)),
                     pos[1] + (uni.t - (pos[1] + rr.top)), 0]);
            } catch (e) {}
        }
        function rootRightEdge(ly) {
            var worst = null, lim = 1e9;
            try {
                var rr = ly.sourceRectAtTime(0, false);
                var basePt = [rr.left + rr.width, rr.top];
                var chains = (parentsOf[T.id] && parentsOf[T.id].length)
                           ? parentsOf[T.id] : [null];
                for (var ci = 0; ci < chains.length; ci++) {
                    var p = ly.sourcePointToComp(basePt);   // -> T space
                    var cur = T, hop = chains[ci], guard = 6;
                    while (hop && guard-- > 0) {
                        p = hop.layer.sourcePointToComp([p[0], p[1]]);
                        cur = hop.comp;
                        var nx = parentsOf[cur.id];
                        hop = (nx && nx.length) ? nx[0] : null;
                    }
                    if (worst === null || p[0] > worst) {
                        worst = p[0]; lim = cur.width - 8;
                    }
                }
            } catch (e) { return null; }
            return (worst === null) ? null : { edge: worst, limit: lim };
        }
        if (!EN_MODE) {
            var enH0 = uni.b - uni.t, guardF = 24, size0 = st.size, fitWhy = "";
            while (guardF-- > 0) {
                placeBlockEarly();
                var re = rootRightEdge(tl);
                var tooWide = (re !== null && re.edge > re.limit);
                var tooTall = false;
                if (fromSidecar && !st.boxText) {
                    // No box to wrap in, so height is ours to control.  A
                    // bound layer keeps its box and re-wraps instead.
                    try {
                        var rh = tl.sourceRectAtTime(0, false).height;
                        tooTall = (rh > enH0 * 1.12);
                    } catch (eH1) {}
                }
                if (!tooWide && !tooTall) break;
                if (st.size <= 45) {               // MIN_RUN_PX, the corpus floor
                    fitWhy = tooWide ? "STILL OFF FRAME at the 45 pt floor" : "";
                    break;
                }
                st.size = st.size * 0.94;
                if (st.leading) st.leading = st.leading * 0.94;
                try { tl.remove(); } catch (eF1) {}
                tl = buildText(null);
                pT = tl.property("Source Text");
            }
            var reF = rootRightEdge(tl);
            L("      frame fit: " + size0.toFixed(0) + " -> " +
              st.size.toFixed(0) + " pt   edge " +
              (reF ? reF.edge.toFixed(0) + "/" + reF.limit.toFixed(0)
                   : "unmeasurable") + (fitWhy ? "   " + fitWhy : ""));
            if (reF && reF.edge > reF.limit) {
                report_rows.push("REBUILD-FAIL|" + T.name +
                                 "|off frame after shrinking to 45 pt|" +
                                 reF.edge.toFixed(0) + ">" + reF.limit.toFixed(0));
                try { tl.remove(); } catch (eF2) {}
                continue;
            }
        }

        // ---- letter-spacing, solved against the master ------------------
        // The first round-trip came back 0.1-1.3% narrow, and the difference
        // image showed why: the error ACCUMULATES left to right, so the last
        // glyph of a line sits ~2 px off while the first is exact.  That is
        // tracking, and the designer set a different value per heading.  It
        // is measurable rather than guessable: render each line on its own,
        // compare with the width the master's glyph masks occupy, and spread
        // the difference over that line's gaps.
        // Solved BY OUTLINING, not by measuring the text rect: a text layer's
        // rect carries side bearings and the italic overhang, so comparing it
        // with the master's pure-ink mask bounds returns ~0 correction while
        // the ink really is narrow.  The instrument has to be the same on both
        // sides -- so the correction is measured on the outlined result, which
        // is what the viewer sees; buildText(lineTrack) applies the answer.
        var lineTrack = [];
        for (var lt0 = 0; lt0 < clean.length; lt0++)
            lineTrack.push(st.tracking || 0);
        // Ink width of one horizontal band of a mask set -- the generated
        // outline is a single layer holding every line, so lines are told
        // apart by where they sit vertically.
        function bandWidth(ly, top, bot) {
            var lo = 1e9, hi = -1e9;
            try {
                var mg = ly.property("ADBE Mask Parade");
                for (var m = 1; m <= mg.numProperties; m++) {
                    var vv = mg.property(m).property("ADBE Mask Shape")
                               .valueAtTime(0, false).vertices;
                    var cy = 0, n2 = 0, xs = [];
                    for (var i2 = 0; i2 < vv.length; i2++) {
                        var pt = ly.sourcePointToComp([vv[i2][0], vv[i2][1]]);
                        cy += pt[1]; n2++; xs.push(pt[0]);
                    }
                    if (!n2) continue;
                    cy /= n2;
                    if (cy < top || cy > bot) continue;
                    for (var x2 = 0; x2 < xs.length; x2++) {
                        if (xs[x2] < lo) lo = xs[x2];
                        if (xs[x2] > hi) hi = xs[x2];
                    }
                }
            } catch (eB) {}
            return (hi > lo) ? (hi - lo) : 0;
        }

        var cmd = app.findMenuCommandId("Create Masks from Text");
        function placeBlock() {
            var rr = tl.sourceRectAtTime(0, false);
            var pos = tl.property("Transform").property("Position").value;
            tl.property("Transform").property("Position").setValue(
                [pos[0] + (uni.l - (pos[0] + rr.left)),
                 pos[1] + (uni.t - (pos[1] + rr.top)), 0]);
        }
        function outlineNow() {
            for (var ss = 1; ss <= T.numLayers; ss++) T.layer(ss).selected = false;
            tl.selected = true;
            var before = T.numLayers;
            app.executeCommand(cmd);
            if (T.numLayers === before) return null;
            for (var g = 1; g <= T.numLayers; g++) {
                var G = T.layer(g);
                if (G === tl) continue;
                if (!isOutlineArt(G) || !/Outlines\s*\d*\s*$/i.test(G.name)) continue;
                var known = false;
                for (var k3 = 0; k3 < solids.length; k3++)
                    if (solids[k3] === G) known = true;
                if (!known) return G;
            }
            return null;
        }
        placeBlock();
        var made = outlineNow();
        if (!made) {
            L("      FAIL outline command produced nothing usable");
            report_rows.push("REBUILD-FAIL|" + T.name + "|no outline layer|" + words);
            try { tl.remove(); } catch (eR) {}
            continue;
        }
        // ---- one corrective pass on the letter-spacing -------------------
        // ONLY for the English round-trip.  There the rebuilt words are the
        // master's own, so any width difference is our error and closing it
        // is the whole proof.  A translation is a different string: matching
        // the master's width would mean stretching the copy, and its size
        // was already decided by the fit contract at apply time.
        var fixed = 0;
        for (var lt2 = 0; EN_MODE && lt2 < clean.length && lt2 < perLine.length; lt2++) {
            var enW = perLine[lt2].b.r - perLine[lt2].b.l;
            var mid = (perLine[lt2].b.t + perLine[lt2].b.b2) / 2;
            var half = (perLine[lt2].b.b2 - perLine[lt2].b.t) * 0.7;
            var gotW = bandWidth(made, mid - half, mid + half);
            var nch = String(clean[lt2]).length;
            if (gotW <= 0 || enW <= 0 || nch < 2) continue;
            if (Math.abs(enW - gotW) < 0.6) continue;
            var add2 = ((enW - gotW) / (nch - 1)) / st.size * 1000;
            if (add2 > 40) add2 = 40;
            if (add2 < -40) add2 = -40;
            // AE REFUSES a fractional tracking value -- "0.777... is not an
            // integer" -- and throws, which a swallowed catch turned into
            // "the correction ran and changed nothing".  One unit is
            // size/1000 px per gap (0.16 px at 160 pt), so rounding costs at
            // most a fraction of a pixel across a line.
            var want2 = Math.round(lineTrack[lt2] + add2);
            if (want2 === Math.round(lineTrack[lt2])) continue;
            lineTrack[lt2] = want2;
            fixed++;
        }
        if (fixed) {
            // Build the corrected version from SCRATCH.  Reusing the text
            // layer across an executeCommand does not work: the handle goes
            // stale, every assignment is accepted, and the second outline
            // comes back byte-identical to the first -- the same silent
            // stale-reference failure as the TextDocument above.  So the
            // first attempt is thrown away entirely and a fresh layer is
            // built with the solved letter-spacing.
            try { made.remove(); } catch (eRm2) {}
            try { tl.remove(); } catch (eRm3) {}
            tl = buildText(lineTrack);
            pT = tl.property("Source Text");
            placeBlock();
            var made2 = outlineNow();
            if (made2) {
                made = made2;
                L("      tracking solved on " + fixed + " line(s): " +
                  lineTrack.join(", "));
            } else {
                report_rows.push("REBUILD-FAIL|" + T.name +
                                 "|lost outline during tracking pass|" + words);
                try { tl.remove(); } catch (eR3) {}
                continue;
            }
        }
        var gb = maskBounds(made, 0);

        // ---- inherit the master's look and timing ------------------------
        var model = perLine[0].ly;
        var nfx = copyEffects(model, made);
        copyTransform(model, made);
        try {
            made.inPoint = model.inPoint;
            made.outPoint = model.outPoint;
            made.startTime = model.startTime;
        } catch (e6) {}
        try { made.blendingMode = model.blendingMode; } catch (e7) {}
        try { if (model.parent) made.parent = model.parent; } catch (e8) {}
        try { made.moveBefore(model); } catch (e9) {}
        // the plain text layer was only scaffolding
        try { tl.remove(); } catch (e10) {}
        // the English artwork steps aside (kept, not deleted, so the aep
        // still shows what the master had)
        for (var d = 0; d < solids.length; d++) {
            try {
                if (solids[d].locked) solids[d].locked = false;
                solids[d].enabled = false;
            } catch (e11) {}
        }
        var dw = (gb.r - gb.l) - (uni.r - uni.l);
        var dh = (gb.b2 - gb.t) - (uni.b - uni.t);
        L("      rebuilt: masks=" + gb.n + " verts=" + gb.pts +
          " effects=" + nfx +
          "  box " + gb.l.toFixed(1) + "," + gb.t.toFixed(1) + " " +
          (gb.r - gb.l).toFixed(1) + "x" + (gb.b2 - gb.t).toFixed(1) +
          "   dL=" + (gb.l - uni.l).toFixed(2) +
          " dT=" + (gb.t - uni.t).toFixed(2) +
          " dW=" + dw.toFixed(2) + " dH=" + dh.toFixed(2));
        report_rows.push("REBUILT|" + T.name + "|" + gb.n + "|" + gb.pts + "|" +
                         nfx + "|" + (gb.l - uni.l).toFixed(2) + "|" +
                         (gb.t - uni.t).toFixed(2) + "|" + dw.toFixed(2) + "|" +
                         dh.toFixed(2) + "|" + text.replace(/\r/g, " / ").substr(0, 60) +
                         "|" + (parentNames.join("+") || "-") +
                         "|" + (fromSidecar ? "sidecar" : "bound"));
    }
} catch (e) {
    L("FATAL " + e.toString() + (e.line ? " @line " + e.line : ""));
}

// A heading that has been rebuilt is no longer a blocked heading.  The apply
// report marked it PAINTFAIL|...|OUTLINEART so nothing could ship in English;
// once the artwork carries the translation that line has to be retired, or
// gate_filter holds a comp that is now correct.  Rewriting the apply report
// keeps ONE source of truth for the gate.
var AR = $.getenv("AE_REBUILD_APPLY_REPORT");
if (AR) {
    try {
        var arf = new File(AR);
        if (arf.exists) {
            arf.encoding = "UTF-8"; arf.open("r");
            var body = arf.read(); arf.close();
            var outL = body.split(/\r\n|\r|\n/), keep = [], cleared = 0;
            for (var q2 = 0; q2 < outL.length; q2++) {
                if (outL[q2].indexOf("PAINTFAIL|") === 0 &&
                    outL[q2].indexOf("OUTLINEART") >= 0) {
                    var f2 = outL[q2].split("|"), was = false;
                    for (var r2 = 0; r2 < report_rows.length; r2++) {
                        if (report_rows[r2].indexOf("REBUILT|") !== 0) continue;
                        // Match on the comps that ACTUALLY embed the rebuilt
                        // title precomp (field 10), not on a name fragment.
                        // The old test stripped "CH_E-PULSE_" and "_TITLE"
                        // down to a number and asked whether the comp name
                        // contained it -- so rebuilding _6_TITLE cleared the
                        // gate on LC COOLANT_6, MULTI E-ATF FLUID_6 and
                        // LC COOLANT_16 alike, including the ones that were
                        // never rebuilt.  Same family of bug as parentsOf.
                        var rf = report_rows[r2].split("|");
                        var owners = String(rf[10] || "").split("+");
                        for (var o2 = 0; o2 < owners.length; o2++)
                            if (owners[o2] && owners[o2] === f2[1]) {
                                was = true; break;
                            }
                        if (was) break;
                    }
                    if (was) {
                        keep.push("PAINTFIXED|" + f2[1] + "|" + f2[2] +
                                  "|outline heading rebuilt in this language");
                        cleared++;
                        continue;
                    }
                }
                keep.push(outL[q2]);
            }
            if (cleared) {
                arf.open("w"); arf.write(keep.join("\n")); arf.close();
                L("  cleared " + cleared + " PAINTFAIL|OUTLINEART line(s) in " +
                  "the apply report -- those headings now carry the translation");
            }
        }
    } catch (eAR) { L("  ! apply-report rewrite: " + eAR.toString()); }
}

try {
    var dst = new File(String(PROJ).replace(/\.aep$/i, "") + "__rebuild.aep");
    if (dst.exists) dst.remove();
    app.project.save(dst);
    L("SAVED " + dst.fsName + "  exists=" + dst.exists);
} catch (eSv) { L("SAVE FAILED " + eSv.toString()); }
app.endSuppressDialogs(false);
var nb = 0, nf = 0, ns = 0;
for (var r = 0; r < report_rows.length; r++) {
    if (report_rows[r].indexOf("REBUILT|") === 0) nb++;
    else if (report_rows[r].indexOf("REBUILD-FAIL|") === 0) nf++;
    else ns++;
}
rep = rep.concat(report_rows);
L("SUMMARY rebuilt=" + nb + " failed=" + nf + " skipped=" + ns);
flush();
app.quit();
