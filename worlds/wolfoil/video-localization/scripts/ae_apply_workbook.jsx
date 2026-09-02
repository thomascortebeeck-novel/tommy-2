// ae_apply_workbook.jsx — apply a language's translated text to a project.
//
// Consumes an apply file written by make_apply.py (pure ASCII, \uXXXX escaped)
// and does only what has to happen inside After Effects: set the text, restore
// the per-run styling, keep the designer's paragraph box, then FIT by type
// size and measure the result.
//
// Fit rule (CLAUDE.md rule 6, generalised): the translated layer may not
// render taller than the English original, and where the layer has more than
// one line the first line must stay on one line.  Every run is scaled by a
// single factor so the designer's relative sizing survives.
//
// Headless AE will not overwrite an existing .aep, so the result is written to
// "<dst>__fit.aep" and the caller swaps it into place (CLAUDE.md rule 1).
//
// Run: AfterFX.exe -m -noui -r ae_apply_workbook.jsx
//      with AE_APPLY_FILE=<path to apply file>

var SCRIPT_DIR = new File($.fileName).parent;
var BASE = SCRIPT_DIR.parent;
var APPLY = new File($.getenv("AE_APPLY_FILE") || "");
var REPORT = new File($.getenv("AE_APPLY_REPORT") ||
                      (BASE.fsName + "/ae-work/apply/_report.txt"));
var HEIGHT_TOL = 1.06;      // the pilots' accepted slack over the EN height
var WIDTH_TOL = 1.04;       // point-text slack over the EN width (matte edges
                            // are tight; bars have less padding than boxes)
var STEP = 0.04;            // type-size search granularity
var FIT_FLOOR = 0.35;       // standing absolute legibility stop (12 Aug)

// ---- R9.3 (Wolf Oil, 13 Aug) ----------------------------------------------
// "On other languages like RU, some words seem to go off screen and this
// should never be the case.  I am fine to reduce font size to ensure it
// always fits the screen."  So a FRAME overrun -- and only a frame overrun --
// may shrink past FIT_FLOOR.  Two stops, whichever binds first, and never
// stricter than the standing floor:
//   * FRAME_MIN_FIT, an absolute factor stop, and
//   * FRAME_MIN_PX, an absolute RENDERED size stop on the layer's smallest
//     run -- a factor floor alone is the wrong shape, because 0.35 of a
//     224 pt title is 78 px while 0.35 of a 45 pt caption is 16 px.
var FRAME_MIN_FIT = 0.20;
var FRAME_MIN_PX = 30;

// ---- R9.2 (Wolf Oil, 13 Aug) ----------------------------------------------
// "To avoid having struggles with the chapters, where font size varies per
// word, let's make it easier and always have the same font size."  A chapter
// (section) card is derived STRUCTURALLY, never from the comp name: it is a
// screen whose whole applied copy is display type, i.e. every run is at least
// CHAP_RATIO of the composition's HEIGHT.  Measured across all seven projects
// the two populations separate cleanly and do not touch --
//   content screens  max min-run/height = 0.0586  (100 pt on 1707)
//   section cards    min min-run/height = 0.0732  (125 pt on 1707)
// -- so the threshold sits in the MIDDLE of that gap (the R6a lesson: never
// pick a threshold at the edge of one side).  Being a RATIO and not a point
// size is what keeps the 2160x3840 Wolf totems out: their body copy is set at
// 140 pt, which is display-sized in absolute terms and 0.036 of that frame.
var CHAP_RATIO = 0.066;

// ---- accent leading (13 Aug, Wolf Oil via Thomas: "doesn't look good yet") --
// The masters set leading to 100% of the type size.  On English all-caps that
// leaves 0.312 em of clear space between rows (cap height is 0.688 em in
// Geogrotesque).  An ACCENTED capital reaches 0.885 em, so the same leading
// leaves 0.115 em -- and if the row above ends in a descender (Spanish's
// inverted question mark 0.190, a Q 0.183, a comma) the ink OVERLAPS.  ES
// rendered the acute of ESTA and the tilde of DISENADA inside the row above.
// English has no accents, so NO rule derived from the EN master can see this:
// the master's leading was never tested against a diacritic.
//
// ROW_GAP_MIN is not chosen, it is measured: over the 139 row pairs the EN
// masters themselves render, the ink gap has median 0.304 em and 5th
// percentile 0.109 em (`run-logs/accent_leading_sweep.json`).  0.11 em is
// therefore "no tighter than 95% of the designer's own rows".  The single
// tightest EN pair (0.050 em, a Wolf body paragraph) is not used as the floor:
// one outlier is not a design intent.
//
// It is applied PER ROW, never as a layer-wide constant.  The eye reads the
// gap between ink, not the distance between baselines, so giving only the
// accented row the space its accents need is what makes the block read
// EVENLY -- and it leaves every row without diacritics exactly as the EN
// design has it.
var ROW_GAP_MIN = 0.11;
var INK = null;             // lazy: scripts/ink_metrics.json
function inkTable() {
    if (INK !== null) return INK;
    INK = {};
    try {
        var f = new File(SCRIPT_DIR.fsName + "/ink_metrics.json");
        if (f.exists) {
            f.encoding = "UTF-8"; f.open("r");
            var body = f.read(); f.close();
            var d = eval("(" + body + ")");      // our own generated table
            if (d && d.faces) INK = d.faces;
        }
    } catch (e) { INK = {}; }
    return INK;
}
// How far the ink of this row reaches above and below the baseline, in em.
// Worst case over the row's characters, which is also what makes it safe when
// a box soft-wraps an authored row into two: both rendered rows are covered by
// the authored row's own worst case.
function rowInk(text, font) {
    var t = inkTable();
    var m = t[font] || t["*"];
    if (!m) return null;
    var a = 0, b = 0, seen = false;
    for (var i = 0; i < text.length; i++) {
        var c = text.charCodeAt(i);
        if (c === 32 || c === 160 || c === 13 || c === 10 || c === 3) continue;
        var v = m[String(c)];
        if (!v) continue;
        seen = true;
        if (v[0] > a) a = v[0];
        if (v[1] > b) b = v[1];
    }
    return seen ? { above: a / 1000, below: b / 1000 } : null;
}
function runAt(runs, off) {
    for (var i = 0; i < runs.length; i++)
        if (runs[i].s <= off && off < runs[i].e) return runs[i];
    return runs.length ? runs[0] : null;
}
// The rows this text will render as, with the character span of each.
function textRows(s) {
    var out = [], start = 0;
    for (var i = 0; i <= s.length; i++) {
        var c = (i < s.length) ? s.charCodeAt(i) : -1;
        if (c === 13 || c === 10 || c === 3 || i === s.length) {
            if (i > start) out.push({ s: start, e: i, t: s.substring(start, i) });
            start = i + 1;
        }
    }
    return out;
}
// The gap THIS layer's own ENGLISH rows achieve, in em.  That is the target,
// and it is the whole reason the fix does not need a chosen number: restore
// the spacing the designer's own text has, whatever ink the translation adds.
// Using a fixed floor instead left ES at 11 px between rows where its
// unaccented neighbours sat at 34 -- clear of collision, still visibly uneven.
// The EN text is measured through the SAME run (size, leading, face, caps),
// so this is the gap the master would show at the size we are rendering.
function enRowGap(src, runs, boxed) {
    if (!src || !runs.length) return ROW_GAP_MIN;
    var rows = textRows(String(src));
    var r0 = runs[0], size = r0.size || 1;
    var lead = (r0.leading !== null) ? r0.leading : size;
    var caps = (r0.caps === "ALL" || r0.caps === "SMALL");
    var above = 0, below = 0, any = false;
    for (var i = 0; i < rows.length; i++) {
        var t = caps ? rows[i].t.toUpperCase() : rows[i].t;
        var v = rowInk(t, r0.fonts[0]);
        if (!v) continue;
        any = true;
        // A BOX row wraps onto itself, so its own ink is both the row above
        // and the row below.  Without this, an EN paragraph written as one
        // authored row fell back to the corpus floor -- which is LOOSER than
        // the master's own lowercase setting (ascender 0.72 over descender
        // 0.21 leaves 0.07 em), so the fix would have opened up 130-odd Dutch
        // and Italian body layers the designer had set perfectly well.
        if (i > 0 || boxed) { if (v.above > above) above = v.above; }
        if (i < rows.length - 1 || boxed) { if (v.below > below) below = v.below; }
    }
    if (!any || (rows.length < 2 && !boxed)) return ROW_GAP_MIN;
    var g = (lead / size) - below - above;
    // NO lower clamp.  The target is the gap the master's own rows achieve,
    // whatever that is -- clamping it up to a corpus floor loosened lowercase
    // body copy the designer sets at 0.07 em, which is changing the EN design
    // where nothing is wrong.  Only the upper cap survives, so an unusually
    // airy EN layer cannot inflate every translation.
    if (g > 0.35) g = 0.35;
    return g;
}
// Per-row leading plan: [{s,e,lead}] in UNSCALED points, plus how much taller
// the block becomes.  Only rows whose own ink needs more space appear.
// `boxed` = the layer is BOX text, so After Effects may soft-wrap an authored
// row into several rendered ones.  That case is most of the corpus -- body
// copy is one authored paragraph -- and an earlier version returned nothing
// for it, because it counted AUTHORED rows and found only one.  A wrapped row
// meets ITSELF above and below, so every authored row of a box layer must
// clear its own ink as well as its predecessor's.  Measuring the worst case
// over the authored row's characters covers every way AE can break it.
function rowLeadPlan(text, runs, src, boxed) {
    var rows = textRows(text);
    var plan = [], extra = 0;
    // A/B switch, and the rollback lever: AE_NO_ACCENTLEAD=1 reproduces the
    // pre-R9.6 spacing exactly.
    if ($.getenv("AE_NO_ACCENTLEAD")) return { spans: plan, extra: 0, gap: 0 };
    if (!rows.length || !runs.length) return { spans: plan, extra: 0, gap: 0 };
    if (rows.length < 2 && !boxed) return { spans: plan, extra: 0, gap: 0 };
    var G = enRowGap(src, runs, boxed);
    for (var k = 0; k < rows.length; k++) {
        var rn = runAt(runs, rows[k].s);
        if (!rn || !rn.size) continue;
        var a = rowInk(rows[k].t, rn.fonts[0]);
        if (!a) continue;
        var belowEm = -1;
        if (boxed) belowEm = a.below;              // this row can wrap onto itself
        if (k > 0) {
            var rp = runAt(runs, rows[k - 1].s);
            var b = rp ? rowInk(rows[k - 1].t, rp.fonts[0]) : null;
            if (b) {
                var prevEm = b.below * (rp.size / rn.size);
                if (prevEm > belowEm) belowEm = prevEm;
            }
        }
        if (belowEm < 0) continue;                 // first row of point text
        var cur = (rn.leading !== null) ? rn.leading : rn.size;
        var need = (G + belowEm + a.above) * rn.size;
        if (need > cur + 0.5) {
            plan.push({ s: rows[k].s, e: rows[k].e, lead: need });
            // a first row's leading does not add block height, it only moves
            // the first baseline; only rows that follow one push the block down
            if (k > 0 || boxed) extra += (need - cur);
        }
    }
    return { spans: plan, extra: extra, gap: G };
}
// Detector (R9.6): does every row still clear the one above by the layer's own
// EN gap?  Recomputed from what the layer ACTUALLY carries after all painting,
// not from the plan -- a harmonization repaint or a lost span would otherwise
// leave the report claiming a spacing the render does not have.
function rowGapAudit(ly, job, factor) {
    var text = job.text, runs = job.runs;
    var rows = textRows(text);
    if (!rows.length || !runs.length) return null;
    var boxed = (job.box !== null);
    if (rows.length < 2 && !boxed) return null;
    var G = enRowGap(job.src, runs, boxed), worst = null, worstRow = 0;
    var doc = null;
    try {
        var p = ly.property("Source Text");
        doc = (p.numKeys > 0) ? p.keyValue(1) : p.value;
    } catch (e) { return null; }
    for (var k = 0; k < rows.length; k++) {
        var rn = runAt(runs, rows[k].s);
        if (!rn || !rn.size) continue;
        var a = rowInk(rows[k].t, rn.fonts[0]);
        if (!a) continue;
        var belowEm = boxed ? a.below : -1;
        if (k > 0) {
            var rp = runAt(runs, rows[k - 1].s);
            var b = rp ? rowInk(rows[k - 1].t, rp.fonts[0]) : null;
            if (b) {
                var pe = b.below * (rp.size / rn.size);
                if (pe > belowEm) belowEm = pe;
            }
        }
        if (belowEm < 0) continue;
        var lead = 0;
        try {
            var cr = doc.characterRange(rows[k].s, rows[k].s + 1);
            lead = cr.autoLeading ? (rn.size * factor * 1.2) : cr.leading;
        } catch (eL) { lead = (rn.leading !== null ? rn.leading : rn.size) * factor; }
        var gap = (lead / (rn.size * factor)) - belowEm - a.above;
        if (worst === null || gap < worst) { worst = gap; worstRow = k; }
    }
    if (worst === null) return null;
    return { gap: worst, want: G, row: worstRow };
}

var rep = [];
var SUBST = 0;          // runs where AE substituted a font we asked for
var ROWMISS = 0;        // layers whose rendered row count left the EN design
var BOXCLIP = 0;        // box-text layers still clipping after the fit rescue
var SHAPEWIDE = 0;      // single-line box text still wider than the EN span
var WIDENROWS = 0;      // v2 rung 2: paragraphs widened back to the EN rows
var BOXGROWN = 0;       // v2 R-V2-5: backing artwork grown with its text
var ROWFIX = 0;         // layers repaired onto the EN design's rows
var PAINTFAIL = 0;      // layers whose translation cannot reach the screen
var PAINTSWAP = 0;      // hidden masters enabled over their EN outline copy
var FRAMECLIP = 0;      // layers whose text still crosses the comp frame edge
var WORDBRK = 0;        // layers where a word would still break mid-word
var CHAPUNI = 0;        // chapter cards set to one uniform type size (R9.2)
var ACCLEAD = 0;        // rows given the leading their diacritics need
var ROWGAP = 0;         // rows still crowding the row above after all that
var FRAMEDEEP = 0;      // layers taken below the floor to stay on frame (R9.3)

// Swap (want-1) plain spaces for hard returns so a SHORTER translation
// occupies the EN design's row count -- no fit factor can make short text
// wrap, so the break is forced at EN's proportional row boundaries.  Same
// length before and after: run offsets stay valid.  Product names are
// NBSP-protected upstream, so a plain space is always a legal break.
function forceRows(text, want) {
    var cut = sepIndex(text);
    if (cut < 0) cut = text.length;
    var head = text.substring(0, cut);
    var arr = head.split(""), prev = -1;
    for (var k = 1; k < want; k++) {
        var ideal = Math.round(head.length * k / want);
        var best = -1, bd = 1e9;
        for (var i = prev + 1; i < head.length; i++) {
            if (arr[i] !== " ") continue;
            var d = Math.abs(i - ideal);
            if (d < bd) { bd = d; best = i; }
        }
        if (best < 0) return null;
        arr[best] = "\r"; prev = best;
    }
    return arr.join("") + text.substring(cut);
}
function L(s) { rep.push(s); }

function unesc(s) {
    return String(s).replace(/\\u([0-9a-fA-F]{4})/g, function (m, h) {
        return String.fromCharCode(parseInt(h, 16));
    });
}
function findCompByKey(proj, key) {
    // Same disambiguation the inventory used: duplicate names get "#n".
    var seen = {};
    for (var i = 1; i <= proj.numItems; i++) {
        var it = proj.item(i);
        if (!(it instanceof CompItem)) continue;
        var k = it.name;
        if (seen[it.name] === undefined) seen[it.name] = 0;
        else { seen[it.name]++; k = it.name + "#" + seen[it.name]; }
        if (k === key) return it;
    }
    return null;
}
// Assigning a font After Effects does not have does NOT throw, and it does not
// change the name you read back either: ask for "NotoSans-Regular" without it
// installed and AE cheerfully reports "NotoSans-Regular" while rendering Times
// New Roman.  Two things that look like detectors and are not:
//   app.fonts.allFonts[i].postScriptName  -- matches none of our installed
//     faces, so filtering on it rejects everything
//   reading range.font back               -- echoes whatever you set
// The one honest signal is fontLocation, the file AE actually resolved to.
// Measured: Geogrotesque-LtIt -> Geogrotesque-LtIt.otf, but
// NotoSans-Regular -> C:\Windows\Fonts\times.ttf.
function familyToken(ps) {
    var s = String(ps).split("-")[0].toLowerCase();
    return s.replace(/[^a-z0-9]/g, "");
}
function resolvedOK(range, want) {
    var loc = "";
    try { loc = String(range.fontLocation); } catch (e) { return true; }
    // Empty is normal for some installed faces (Geogrotesque-Rg reports none),
    // so absence of evidence is not evidence of substitution.
    if (!loc) return true;
    var base = loc.replace(/\\/g, "/").split("/").pop().toLowerCase()
                  .replace(/[^a-z0-9]/g, "");
    return base.indexOf(familyToken(want)) >= 0;
}
function hasLetter(s) {
    // Letters or digits, Latin (with accents) or Cyrillic.  A run without any
    // cannot look "wrong typeface" -- it is arrows, checkmarks, spaces.
    // Escaped ranges only: ExtendScript reads un-BOMed source in the system
    // codepage, and a literal accented char inside a range would corrupt it.
    var re = new RegExp("[A-Za-z0-9"
        + String.fromCharCode(0xC0) + "-" + String.fromCharCode(0x24F)
        + String.fromCharCode(0x400) + "-" + String.fromCharCode(0x4FF)
        + "]");
    return re.test(String(s));
}
function setFontSafe(range, cands, deco) {
    for (var c = 0; c < cands.length; c++) {
        try {
            range.font = cands[c];
            if (resolvedOK(range, cands[c])) return cands[c];
        } catch (e) {}
    }
    // Nothing resolved to the family we asked for.  Take the first that can be
    // set at all, but mark it so the run reports a substitution rather than
    // shipping the wrong typeface quietly.  Decorative runs are exempt from
    // the fatal count: the masters' arrow glyphs (U+27A1, and the
    // translators' U+2192) have no glyph in ANY Geogrotesque, so a fallback
    // there is the only possible rendering -- on the client's machines as
    // much as ours -- and blocking 282 renders on it would be the guard
    // crying wolf.
    for (var d = 0; d < cands.length; d++) {
        try {
            range.font = cands[d];
            if (deco) return "~" + cands[d];
            SUBST++;
            return "!" + cands[d];
        } catch (e2) {}
    }
    return null;
}
function sepIndex(s) {
    for (var i = 0; i < s.length; i++) {
        var c = s.charCodeAt(i);
        if (c === 3 || c === 13 || c === 10) return i;
    }
    return -1;
}
function hexToRgb(h) {
    if (!h || h.charAt(0) !== "#" || h.length < 7) return null;
    return [parseInt(h.substr(1, 2), 16) / 255,
            parseInt(h.substr(3, 2), 16) / 255,
            parseInt(h.substr(5, 2), 16) / 255];
}
// Setting the text resets every character to the first run's appearance, so
// each run's colour, tracking and leading must be restored explicitly -- not
// only its font and size.  A white product name came back purple because of
// exactly this.
// Split [s,e) of text into alternating normal / decorative sub-spans.  A
// character is decorative from U+2190 up: arrows, checkmarks, dingbats,
// emoji.  The translators write arrows INSIDE sentences, so a master run
// mapped onto the translation can span letters and an arrow together; the
// letters must be verified strictly while the arrow can only ever come from
// a symbol font, and one range cannot be both.
function decoSpans(text, s, e) {
    var out = [], cur = s;
    for (var i = s + 1; i < e; i++) {
        var a = text.charCodeAt(i) >= 0x2190;
        var b = text.charCodeAt(cur) >= 0x2190;
        if (a !== b) { out.push([cur, i, b]); cur = i; }
    }
    if (cur < e) out.push([cur, e, text.charCodeAt(cur) >= 0x2190]);
    return out;
}
function styleDoc(td, text, runs, factor, used) {
    for (var r = 0; r < runs.length; r++) {
        var R = runs[r];
        if (R.e <= R.s) continue;
        var subs = decoSpans(text, R.s, Math.min(R.e, text.length));
        var names = [];
        for (var q = 0; q < subs.length; q++) {
        var range = td.characterRange(subs[q][0], subs[q][1]);
        var seg = text.substring(subs[q][0], subs[q][1]);
        // Decorative characters ask the masters' own decoration font first --
        // the EN files draw their arrows from EmojiOneColor.
        var cands = subs[q][2] ? ["EmojiOneColor"].concat(R.fonts) : R.fonts;
        var f = setFontSafe(range, cands, subs[q][2] || !hasLetter(seg));
        names.push(f || "FAIL:" + cands[0]);
        try { range.fontSize = R.size * factor; } catch (eS) {}
        if (R.italic) { try { range.fauxItalic = true; } catch (eI) {} }
        if (R.fill) {
            var rgb = hexToRgb(R.fill);
            if (rgb) {
                try { range.applyFill = true; range.fillColor = rgb; } catch (eF) {}
            }
        }
        if (R.caps) {
            try {
                range.fontCapsOption =
                    (R.caps === "ALL") ? FontCapsOption.FONT_ALL_CAPS :
                    (R.caps === "SMALL") ? FontCapsOption.FONT_SMALL_CAPS :
                    FontCapsOption.FONT_NORMAL_CAPS;
            } catch (eC) {}
        }
        if (R.tracking !== null) { try { range.tracking = R.tracking; } catch (eT) {} }
        if (R.leading !== null) {
            try { range.autoLeading = false; range.leading = R.leading * factor; }
            catch (eL) {}
        } else {
            // Auto-leading has to be RE-ASSERTED, not left alone.  Setting the
            // text resets every character to the first run's appearance
            // (rule 5), so a run the master leaves on auto silently inherits
            // the first run's ABSOLUTE leading -- and inherits it unscaled, so
            // it does not even follow the fit factor.  17 of 758 multi-run
            // layers mix auto and explicit leading and were exposed to this.
            // Same failure family as the WAAROM HET / ASSORTIMENT collision.
            try { range.autoLeading = true; } catch (eA) {}
        }
        }
        if (used) used.push(names.join("+"));
    }
    return td;
}
// Write text + styling at a given scale factor.  Returns the fonts actually used.
//
// Source Text may be keyframed (4 such layers across the client's projects).
// setValue() throws on an animated property, and blanket-overwriting every
// key would destroy copy that differs between keyframes -- so keys are matched
// against the English source and anything else is left alone and reported.
function paint(ly, text, runs, factor, src, plan) {
    var p = ly.property("Source Text");
    var used = [];
    // Row leading goes on LAST, in its own get->set cycle, for the same reason
    // caps do: a value written inside the combined styleDoc pass does not
    // survive it.  Applied per row span, scaled with the fit factor like every
    // other measurement here.
    function applyPlan(doc) {
        if (!plan || !plan.length) return false;
        var any = false;
        for (var q = 0; q < plan.length; q++) {
            try {
                var cr = doc.characterRange(plan[q].s,
                                            Math.min(plan[q].e, text.length));
                cr.autoLeading = false;
                cr.leading = plan[q].lead * factor;
                any = true;
            } catch (eP) {}
        }
        return any;
    }
    try {
        if (p.numKeys > 0) {
            var touched = 0;
            for (var k = 1; k <= p.numKeys; k++) {
                var kd = p.keyValue(k);
                if (src !== null && String(kd.text) !== src && String(kd.text) !== text)
                    continue;
                kd.text = text;
                p.setValueAtKey(k, kd);
                var kd2 = p.keyValue(k);
                styleDoc(kd2, text, runs, factor, touched ? null : used);
                applyPlan(kd2);
                p.setValueAtKey(k, kd2);
                touched++;
            }
            if (!touched) L("      NOTE keyframed layer, no key matched the English source");
            else if (touched < p.numKeys)
                L("      NOTE keyframed: " + touched + " of " + p.numKeys +
                  " keys replaced; the rest hold different copy");
        } else {
            var td = p.value;
            td.text = text;
            p.setValue(td);
            var td2 = p.value;
            styleDoc(td2, text, runs, factor, used);
            p.setValue(td2);
            // fontCapsOption does not survive the combined styleDoc pass:
            // the 12 Aug probe showed a master in ALL CAPS arriving as SMALL
            // CAPS after apply, while the same assignment on a FRESH doc in
            // its own get->set cycle sticks.  Re-assert caps that exact way.
            var td3 = p.value, capsSet = false;
            for (var rc = 0; rc < runs.length; rc++) {
                var RC = runs[rc];
                if (!RC.caps || RC.e <= RC.s) continue;
                try {
                    td3.characterRange(RC.s, Math.min(RC.e, text.length))
                       .fontCapsOption =
                        (RC.caps === "ALL") ? FontCapsOption.FONT_ALL_CAPS :
                        (RC.caps === "SMALL") ? FontCapsOption.FONT_SMALL_CAPS :
                        FontCapsOption.FONT_NORMAL_CAPS;
                    capsSet = true;
                } catch (eC2) {}
            }
            if (capsSet) p.setValue(td3);
            var td4 = p.value;
            if (applyPlan(td4)) p.setValue(td4);
        }
    } catch (e) { L("      style ERR " + e.toString()); }
    return used;
}
// Widest single WORD of a text, rendered at full size, in layer units.
//
// This is the number rule R4 turns on.  After Effects does not overflow a box:
// when a word is wider than the box it breaks the WORD, so `BELANGRIJKSTE`
// came back as `BELANGRI / JKSTE`.  Nothing in the height or line-count checks
// can see that -- a broken word still occupies whole lines -- so it has to be
// measured directly.
//
// Type width scales linearly with type size, so ONE measurement per word gives
// the exact largest factor that keeps every word whole: box / widestWord.  No
// search, no guessing.  Each word is painted with the style of the run that
// covers its first character, because a title set in two sizes (224 and 175 pt
// on the Champion key-benefits card) would otherwise be measured at the wrong
// one.
//
// Keyframed layers are skipped: painting a probe word would have to touch every
// key, and `paint` matches keys on their English source, so the real text could
// not be put back afterwards.  Those layers are titles in no project here.
function widestWordWidth(ly, text, runs, t) {
    // The probe MUST run in an OVERSIZED box.  Measured inside the designer's
    // box the answer is worthless: AE breaks a word that does not fit, so the
    // rect it reports is the width of the BROKEN word, which is by definition
    // no wider than the box.  `wordW > box` could then only be satisfied by a
    // side bearing overhanging by a unit or two -- and that is exactly what
    // happened.  Across 2541 layer-applications the guard fired ONCE, at 2.7%
    // over, while the font metrics say 132 layers really do hold a word too
    // wide for their box.  A guarantee that cannot observe its own failure case
    // is not a guarantee.  Widening to 8x first is the same escape the natW
    // measurement further down already uses.
    var best = 0, p0 = null, box0 = null;
    try {
        p0 = ly.property("Source Text");
        if (p0.numKeys > 0) return 0;    // see the note on keyframed layers below
        var d0 = p0.value;
        if (d0.boxText) box0 = d0.boxTextSize;
    } catch (eB) { return 0; }
    if (!runs || !runs.length) return 0;
    var setBoxW = function (w) {
        try {
            var d = p0.value, sz = d.boxTextSize;
            if (sz) { d.boxTextSize = [w, sz[1]]; p0.setValue(d); }
        } catch (eS) {}
    };
    if (box0) setBoxW(box0[0] * 8);
    try { if (ly.property("Source Text").numKeys > 0) return 0; } catch (eK) { return 0; }
    if (!runs || !runs.length) return 0;
    var s = String(text), re = /[^\s]+/g, m;
    while ((m = re.exec(s)) !== null) {
        var w = m[0], off = m.index, r = null;
        for (var i = 0; i < runs.length; i++)
            if (runs[i].s <= off && off < runs[i].e) { r = runs[i]; break; }
        if (r === null) r = runs[0];
        paint(ly, w, [{ s: 0, e: w.length, size: r.size, italic: r.italic,
                        fonts: r.fonts, fill: r.fill, tracking: r.tracking,
                        leading: r.leading, caps: r.caps }], 1.0, null);
        try {
            var ww = ly.sourceRectAtTime(t, false).width;
            if (ww > best) best = ww;
        } catch (eM) {}
    }
    if (box0) setBoxW(box0[0]);          // leave the layer as we found it
    return best;
}

// Height of the whole layer as it stands now, i.e. the English block, at the
// same instant the fitter will measure the translation.  The inventory's
// recorded height is a maximum over several sample times, so comparing against
// it mixes two different measurements and makes the fit needlessly cautious.
// How far right does this layer actually reach, in the frame the viewer sees?
// `sourcePointToComp` reads the time from `comp.time`, so that has to be set
// per sample or every measurement comes back from wherever the comp happened
// to be parked.  Returns null when the layer cannot be measured at all, which
// callers must treat as "no evidence", never as "it fits".
function frameEdge(ly, t) {
    try {
        var cc = ly.containingComp;
        cc.time = t;
        var rr = ly.sourceRectAtTime(t, false);
        return ly.sourcePointToComp([rr.left + rr.width, rr.top])[0];
    } catch (e) { return null; }
}

// R9.8.  This margin was 8 px -- 0.4% of a 1920 frame -- which only ever
// caught text that had ALREADY crossed the edge.  It passed RU `OEM SPECIFIC
// 5W-30 UHPD_1-PURPOSE` sitting 43 px from the edge while that card's own
// English design stopped 776 px short: a 733 px overrun, on screen, gate-clean.
// SHAPEWIDE could not catch it either, because a box layer is allowed to fill
// its box and the box is wider than the English ever used.  So the check that
// R9.3 actually asks for ("should never go off screen") is a title-safe
// margin, not a zero-crossing test.
//
// Proportional, so it holds for any comp size rather than assuming 1920.  The
// 8 px floor keeps tiny comps from being handed a margin wider than their own
// type.  Still ours and not the client's -- overridable without a code change
// so a stricter house standard (5% = 96 px at 1920) costs one env var.
var FRAME_MARGIN_PCT = 0.035;
(function () {
    var e = $.getenv("AE_FRAME_MARGIN_PCT");
    if (e && !isNaN(parseFloat(e))) FRAME_MARGIN_PCT = parseFloat(e);
})();
function frameLimit(ly) {
    try {
        var w = ly.containingComp.width;
        return w - Math.max(8, Math.round(w * FRAME_MARGIN_PCT));
    } catch (e) { return 1e9; }
}

// Box width setter shared by the widen block and the rescue loop, so the
// rescue can pull an over-widened box back toward the master's.
function setBoxWidthOf(ly, w) {
    try {
        var p = ly.property("Source Text");
        var d = p.value, s = d.boxTextSize;
        if (s && Math.abs(s[0] - w) > 1) { d.boxTextSize = [w, s[1]]; p.setValue(d); }
    } catch (e) {}
}

// ---- R-V2-5 (Thomas, 17 Aug): drawn artwork grows with its text -----------
// The red banner of COOLANT_2, the ADDITIVES cards of _3-COMPOSITION: when a
// translation runs wider than the artwork behind it, v1 shrank the text to
// the EN span.  v2 makes the box bigger instead -- growing RIGHTWARD only,
// preserving the design's own padding (backingPad, measured by
// make_safe_limits from the EN master), and only on a parametric rectangle
// whose size is not keyframed.  Anything else is reported, never guessed at.
function findRectPath(ly) {
    function walk(grp) {
        var i, p, r;
        for (i = 1; i <= grp.numProperties; i++) {
            p = grp.property(i);
            if (!p) continue;
            if (p.matchName === "ADBE Vector Shape - Rect") return p;
            if (p.matchName === "ADBE Vector Group") {
                r = walk(p.property("ADBE Vectors Group"));
                if (r) return r;
            }
        }
        return null;
    }
    try { return walk(ly.property("ADBE Root Vectors Group")); }
    catch (e) { return null; }
}

function growBacking(ly, t, job) {
    var comp = ly.containingComp;
    var tR = frameEdge(ly, t);
    if (tR === null) return "text edge unmeasurable";
    var rT;
    try { rT = ly.sourceRectAtTime(t, false); } catch (e0) { return "text rect unmeasurable"; }
    var pTL = ly.sourcePointToComp([rT.left, rT.top]);
    var pBL = ly.sourcePointToComp([rT.left, rT.top + rT.height]);
    var tTop = Math.min(pTL[1], pBL[1]), tBot = Math.max(pTL[1], pBL[1]);
    var tLeft = pTL[0];
    // the TIGHTEST enabled non-text layer containing the text's left edge
    // and vertical band: the card, not a section panel behind the column
    var best = null, bestW = 1e9, i, c, b, r, q0, q1;
    for (i = 1; i <= comp.numLayers; i++) {
        c = comp.layer(i);
        if (c.index === ly.index || c instanceof TextLayer || !c.enabled)
            continue;
        try {
            r = c.sourceRectAtTime(t, false);
            q0 = c.sourcePointToComp([r.left, r.top]);
            q1 = c.sourcePointToComp([r.left + r.width, r.top + r.height]);
            b = { x0: Math.min(q0[0], q1[0]), x1: Math.max(q0[0], q1[0]),
                  y0: Math.min(q0[1], q1[1]), y1: Math.max(q0[1], q1[1]) };
        } catch (e1) { continue; }
        if (b.y0 <= tTop + 12 && b.y1 >= tBot - 12 && b.x0 <= tLeft + 12 &&
            b.x1 > tLeft && (b.x1 - b.x0) < bestW) {
            bestW = b.x1 - b.x0;
            best = { ly: c, box: b };
        }
    }
    if (!best) return "no backing layer found";
    var pad = job.backingPad > 0 ? Math.min(job.backingPad, 120) : 30;
    var need = (tR + pad) - best.box.x1;
    if (need <= 1) return null;                 // already covered
    var maxX1 = comp.width - 8;
    if (best.box.x1 + need > maxX1) need = maxX1 - best.box.x1;
    if (need <= 1) return "no room to grow";
    var rect = findRectPath(best.ly);
    if (!rect) return "backing is not a parametric rectangle";
    var sizeP = rect.property("ADBE Vector Rect Size");
    var posP = rect.property("ADBE Vector Rect Position");
    if (!sizeP) return "rectangle has no size property";
    if (sizeP.numKeys > 0 || (posP && posP.numKeys > 0))
        return "rectangle size/position is keyframed";
    function rightOf() {
        try {
            var r2 = best.ly.sourceRectAtTime(t, false);
            var w0 = best.ly.sourcePointToComp([r2.left, r2.top]);
            var w1 = best.ly.sourcePointToComp([r2.left + r2.width, r2.top]);
            return Math.max(w0[0], w1[0]);
        } catch (e2) { return null; }
    }
    // Grow rightward only: Size +d widens both ways in shape space, so the
    // rect's own Position moves +d/2 to pin the left edge.  Comp px per
    // shape px is measured with a 10 px probe -- whatever the transform
    // chain is, the probe knows it.
    var before = best.box.x1;
    var sv0 = sizeP.value, pv0 = posP ? posP.value : null;
    sizeP.setValue([sv0[0] + 10, sv0[1]]);
    if (posP) posP.setValue([pv0[0] + 5, pv0[1]]);
    var probed = rightOf();
    if (probed === null || probed - before < 0.2) {
        sizeP.setValue(sv0);
        if (posP) posP.setValue(pv0);
        return "growth had no measurable effect";
    }
    var ratio = (probed - before) / 10;         // comp px per shape px
    var total = 10 + (need - (probed - before)) / ratio;
    if (total < 0) total = 0;
    sizeP.setValue([sv0[0] + total, sv0[1]]);
    if (posP) posP.setValue([pv0[0] + total / 2, pv0[1]]);
    return "grown";
}

// ---- silent-paint rescue (13 Aug) -----------------------------------------
// The designers OUTLINED some headings: the pixels the viewer sees come from
// "<text> Outlines" solids (per-glyph masks) inside a CH_*_TITLE precomp, and
// the editable text layer below it is switched OFF.  Editing that hidden
// layer succeeds, measures fine, and changes nothing on screen -- the EN
// outline paints instead, which is how FLUID_7 / LC COOLANT_6/_8 shipped
// English headings while the apply report said x1.00.
function normTxt(s) {
    return String(s).replace(/[\x03\r\n]/g, " ").replace(/\s+/g, " ")
                    .replace(/^\s+|\s+$/g, "").toUpperCase();
}
// Does a layer name look like an outlined copy of the EN source text?
// "Create Outlines" names its solids "<text> Outlines", and designers also
// split one heading into per-word solids ("SUPERIOR ", "CORROSION ",
// "PROTECTION").  Three accepted shapes, in tightening order: the stripped
// name IS the EN text; the stripped name is a piece OF the EN text (the
// per-word solids); or the EN text sits inside a name that carried an
// explicit "Outlines" suffix.  The last needs the suffix as evidence --
// a bare substring the other way round would let a scratch layer reading
// "E-PULSE" claim the live brand-title precomp as its outline copy.
function nameEchoesText(name, enNorm) {
    var hadOutlines = /OUTLINES?\s*\d*\s*$/i.test(String(name));
    var n = normTxt(String(name).replace(/\s*OUTLINES?\s*\d*\s*$/i, ""));
    if (n.length < 4) return false;
    if (n === enNorm) return true;
    if (enNorm.indexOf(n) >= 0) return true;
    return hadOutlines && n.indexOf(enNorm) >= 0;
}
// Is this layer OUTLINE ARTWORK -- lettering that exists only as glyph mask
// paths?  Layer > Create > "Create Masks from Text" leaves one mask per glyph,
// named after the letter, on a solid, and the designers then stroke those
// paths (ADBE Stroke, animated End = the draw-on).  Such a layer cannot be
// re-lettered by setting text anywhere: the glyphs ARE the geometry.
// Signature: >= 4 masks and most of them named with one or two characters.
function isOutlineArt(ly) {
    try {
        var mg = ly.property("ADBE Mask Parade");
        var n = mg.numProperties;
        if (n < 4) return false;
        var letters = 0;
        for (var m = 1; m <= n; m++)
            if (String(mg.property(m).name).length <= 2) letters++;
        return letters >= n * 0.5;
    } catch (e) { return false; }
}
// Enabled non-text layers in the comp that repaint the target's ENGLISH:
// either named "<EN text> Outlines" themselves, or a precomp holding such
// layers.  Only these may be switched off in the target's favour -- a hidden
// layer with NO covering EN copy is designer scratch, and enabling it would
// ADD text the EN design never shows.
// Each cover reports whether it is outline artwork, because that decides
// whether the language can be fixed by visibility alone.
function coveringEnCopies(comp, target, enSrc) {
    var enNorm = normTxt(enSrc), out = [];
    if (enNorm.length < 4) return out;
    for (var i = 1; i <= comp.numLayers; i++) {
        var c = comp.layer(i);
        if (c === target) continue;
        try { if (!c.enabled || c instanceof TextLayer) continue; } catch (e0) { continue; }
        // must share screen time with the target
        try {
            if (c.outPoint <= target.inPoint || c.inPoint >= target.outPoint) continue;
        } catch (e1) {}
        if (nameEchoesText(c.name, enNorm)) {
            out.push({ ly: c, art: isOutlineArt(c) });
            continue;
        }
        var src = null;
        try { src = c.source; } catch (e2) {}
        if (src instanceof CompItem) {
            // Only NON-text inner layers count as outline evidence: a text
            // layer whose name echoes the words is live type (layer names
            // default to their text), not a frozen copy of it.
            var hits = 0, art = false;
            for (var k = 1; k <= src.numLayers; k++) {
                try {
                    var il = src.layer(k);
                    if (il.enabled && !(il instanceof TextLayer) &&
                        nameEchoesText(il.name, enNorm)) {
                        hits++;
                        if (isOutlineArt(il)) art = true;
                    }
                } catch (e3) {}
            }
            if (hits > 0) out.push({ ly: c, art: art });
        }
    }
    return out;
}

function currentBlockHeight(ly, t) {
    try { return ly.sourceRectAtTime(t, false).height; } catch (e) { return -1; }
}
// Every measurement below works on a temporary DUPLICATE, and a duplicate of a
// LOCKED layer is itself locked -- `remove()` then throws "Can not call method
// remove on Layer ... because the Layer is locked", outside the try that
// guards the measurement, which kills the whole apply.  It cost the
// CH_Product_Engine_oil_HD RU run when the deck started translating the locked
// layer "key benefits 2".  Unlock, remove, and never let the cleanup throw.
function killDup(dup) {
    try { if (dup.locked) dup.locked = false; } catch (e) {}
    try { dup.remove(); } catch (e2) {}
}
// Set every character of a text document to ONE absolute size.  Leading goes
// with it: the masters set leading == size (100%), so leaving a 224 pt line
// height under 125 pt type would measure a block that nothing will render.
function forceUniform(td, uni, lead) {
    var txt = String(td.text);
    for (var i = 0; i < txt.length; i++) {
        try {
            var cr = td.characterRange(i, i + 1);
            cr.fontSize = uni;
            try {
                if (lead === null || lead === undefined) cr.autoLeading = true;
                else { cr.autoLeading = false; cr.leading = lead; }
            } catch (eL) {}
        } catch (e) {}
    }
    return td;
}
// The ENGLISH block measured as if it had been set at ONE size -- the
// reference a uniformised chapter card (R9.2) has to be judged against.
// Measuring the master at its authored 224/125 mix and then comparing a
// 125-only translation to it would read as "a row went missing" on the
// `normH < enH * 0.6` detector: the block really is shorter, by design.
// Both the height AND the width are wanted: the EN-span cap (fit contract
// rule 4) compares the translation against the master's rendered width, and
// on a uniformised card the master's MIXED-size width is a span the approved
// design no longer shows.  Judging a 125 pt card against the width its 224 pt
// row used to reach cost EN_CH_PRO RACING..._1-PURPOSE ES four size steps for
// no design reason -- the cap has to move with the rule.
function currentBlockRectAtSize(ly, t, uni, lead) {
    var dup = ly.duplicate(), out = { h: -1, w: -1 };
    try {
        var dp = dup.property("Source Text");
        while (dp.numKeys > 0) dp.removeKey(1);
        var d = dp.value;
        dp.setValue(d);
        var d2 = dp.value;
        forceUniform(d2, uni, lead);
        dp.setValue(d2);
        var r = dup.sourceRectAtTime(t, false);
        out.h = r.height; out.w = r.width;
    } catch (e) {}
    killDup(dup);
    return out;
}
// Height of the text before the first separator, as the layer stands now.
// Used to capture the ENGLISH first segment before anything is overwritten.
// `uni` > 0 measures it at one uniform size instead (R9.2 chapter cards).
function currentHeadHeight(ly, t, uni, lead) {
    var p = ly.property("Source Text");
    var td = (p.numKeys > 0) ? p.keyValue(1) : p.value;
    var txt = String(td.text);
    var cut = sepIndex(txt);
    if (cut < 0) cut = txt.length;   // no separator: the whole text is the head
    var dup = ly.duplicate(), h = -1;
    try {
        var dp = dup.property("Source Text");
        while (dp.numKeys > 0) dp.removeKey(1);      // temp copy: keys not wanted
        var d = dp.value;
        d.text = txt.substring(0, cut);
        dp.setValue(d);
        if (uni > 0) {
            var d2 = dp.value;
            forceUniform(d2, uni, lead);
            dp.setValue(d2);
        }
        h = dup.sourceRectAtTime(t, false).height;
    } catch (e) {}
    killDup(dup);
    return h;
}
// Rendered height of the ENGLISH first segment with every character scaled by
// `s`.  At a small enough scale the segment certainly occupies one line, which
// turns the measurement into a per-line unit for THIS text -- including any
// accents or descenders it happens to contain.  A fixed sample string cannot
// do that: "Xg" under an All-Caps layer loses its descender, while Cyrillic
// "ШИРОКИЙ" gains a breve above cap height, and the two disagree by 25%.
function currentHeadHeightScaled(ly, t, s, uni, lead) {
    var p = ly.property("Source Text");
    var td = (p.numKeys > 0) ? p.keyValue(1) : p.value;
    var txt = String(td.text);
    var cut = sepIndex(txt);
    if (cut < 0) cut = txt.length;   // no separator: the whole text is the head
    var head = txt.substring(0, cut);
    var dup = ly.duplicate(), h = -1;
    try {
        var dp = dup.property("Source Text");
        while (dp.numKeys > 0) dp.removeKey(1);
        var d = dp.value;
        d.text = head;
        dp.setValue(d);
        var d2 = dp.value;
        if (uni > 0) forceUniform(d2, uni, lead);
        for (var i = 0; i < head.length; i++) {
            var cr = d2.characterRange(i, i + 1);
            cr.fontSize = cr.fontSize * s;
        }
        dp.setValue(d2);
        h = dup.sourceRectAtTime(t, false).height;
    } catch (e) {}
    killDup(dup);
    return h;
}
// Smallest run this layer actually paints -- the run that decides how far the
// frame rescue (R9.3) may go before the type stops being readable.
function minRunSize(runs) {
    var mn = 0;
    for (var i = 0; i < runs.length; i++) {
        if (runs[i].e <= runs[i].s) continue;
        if (!mn || runs[i].size < mn) mn = runs[i].size;
    }
    return mn;
}
// R9.3's floor: how far this layer may shrink when the ONLY thing still wrong
// is that it crosses the frame edge.  Deeper than the standing floor, but
// never shallower -- a body layer whose smallest run is 45 pt keeps 0.35,
// while a 224 pt title is allowed all the way to 0.20 (44.8 rendered px).
function frameFloorOf(runs) {
    if ($.getenv("AE_NO_FRAMEDEEP")) return FIT_FLOOR;   // pre-R9.3 behaviour
    var mn = minRunSize(runs);
    if (!mn) return FIT_FLOOR;
    return Math.min(FIT_FLOOR, Math.max(FRAME_MIN_FIT, FRAME_MIN_PX / mn));
}
// Does the translated first segment still occupy no more LINES than the
// English one did?
//
// Two earlier versions of this rule were wrong in different ways.  "Must
// render on ONE line" is right for a headline and impossible for a paragraph
// that merely ends in a line break, so those shrank to the floor.  Comparing
// raw pixel heights then punished Russian, because substituted Bahnschrift has
// a taller line box than Geogrotesque at the same point size -- identical line
// count, larger number.  Counting lines is what the eye actually judges, and
// it is font-agnostic.
function headHeightAt(ly, text, runs, factor, t) {
    var cut = sepIndex(text);
    if (cut < 0) cut = text.length;  // no separator: the whole text is the head
    var head = text.substring(0, cut);
    var dup = ly.duplicate(), h = -1;
    try {
        var dp = dup.property("Source Text");
        while (dp.numKeys > 0) dp.removeKey(1);
        var sub = [];
        for (var r = 0; r < runs.length; r++)
            if (runs[r].s < cut)
                sub.push({ s: runs[r].s, e: Math.min(runs[r].e, cut),
                           size: runs[r].size, italic: runs[r].italic,
                           fonts: runs[r].fonts, fill: runs[r].fill,
                           tracking: runs[r].tracking, leading: runs[r].leading });
        paint(dup, head, sub, factor, null);
        h = dup.sourceRectAtTime(t, false).height;
    } catch (e) {}
    killDup(dup);
    return h;
}

// ---------- read the apply file ---------------------------------------------
if (!APPLY.exists) {
    REPORT.encoding = "UTF-8"; REPORT.open("w");
    REPORT.write("APPLY FILE MISSING: " + APPLY.fsName); REPORT.close();
    app.quit();
}
APPLY.open("r"); var raw = APPLY.read(); APPLY.close();
var lines = raw.split(/\r\n|\r|\n/);

var srcPath = null, dstPath = null, slug = null, lang = null;
// Box text CLIPS below its box, and sourceRectAtTime then reports only the
// visible rows -- so a too-long headline passes every height and row check
// while its tail is INVISIBLE (12 Aug: RU COOLANT_0 shipped "...С НИЗКОЙ"
// and silently swallowed "ЭЛЕКТРОПРОВОДНОСТЬЮ ДЛЯ ЭЛЕКТРОМОБИЛЕЙ").
// Measure with the box temporarily 8x tall -- the same escape hatch the
// widestWordWidth probe uses sideways -- then restore the designer's box.
function unclippedBoxHeight(ly, t) {
    try {
        var p = ly.property("Source Text");
        if (p.numKeys > 0) return -1;
        var d = p.value;
        if (!d.boxText) return -1;
        var sz = d.boxTextSize, bw = sz[0], bh = sz[1];
        d.boxTextSize = [bw, bh * 8];
        p.setValue(d);
        var h = -1;
        try { h = ly.sourceRectAtTime(t, false).height; } catch (e1) {}
        var d2 = p.value;
        d2.boxTextSize = [bw, bh];
        p.setValue(d2);
        return h;
    } catch (e) { return -1; }
}

var jobs = [], cur = null;
for (var i = 0; i < lines.length; i++) {
    var ln = lines[i];
    if (!ln) continue;
    var f = ln.split("|");
    if (f[0] === "PROJECT") { slug = unesc(f[1]); srcPath = unesc(f[2]); dstPath = unesc(f[3]); }
    else if (f[0] === "LANG") { lang = f[1]; }
    else if (f[0] === "LAYER") { cur = { comp: unesc(f[1]), index: parseInt(f[2], 10),
                                         name: unesc(f[3]), runs: [], box: null,
                                         enH: 0, headOne: 0, minF: 0.62,
                                         widen: 1.0, nbMinF: 0.62, nbWiden: 1.0,
                                         maxRight: 0, backed: false,
                                         backingPad: 0, src: null }; }
    else if (f[0] === "TEXT" && cur) { cur.text = unesc(f[1]); }
    else if (f[0] === "SRC" && cur) { cur.src = unesc(f[1]); }
    else if (f[0] === "RUN" && cur) {
        cur.runs.push({ s: parseInt(f[1], 10), e: parseInt(f[2], 10),
                        size: parseFloat(f[3]), italic: f[4] === "1",
                        fonts: unesc(f[5]).split(";"),
                        fill: (f[6] && f[6] !== "-") ? f[6] : null,
                        tracking: (f[7] && f[7] !== "-") ? parseFloat(f[7]) : null,
                        leading: (f[8] && f[8] !== "-") ? parseFloat(f[8]) : null,
                        caps: f[9] || null });
    }
    else if (f[0] === "BOX" && cur) { cur.box = parseFloat(f[1]); }
    else if (f[0] === "FIT" && cur) {
        cur.enH = parseFloat(f[1]); cur.headOne = parseInt(f[2], 10);
        cur.minF = parseFloat(f[3]);
        cur.widen = (f.length > 4) ? parseFloat(f[4]) : 1.0;
        // R4's own allowance, used only if a word would otherwise break
        cur.nbMinF = (f.length > 5) ? parseFloat(f[5]) : cur.minF;
        cur.nbWiden = (f.length > 6) ? parseFloat(f[6]) : cur.widen;
        // Master's rendered width, checked for POINT text only: it never
        // wraps, so a longer translation keeps the master's height and slides
        // sideways out of any matte (COOLANT_5's white bar) unseen by the
        // height rule.
        cur.enW = (f.length > 7) ? parseFloat(f[7]) : 0;
    }
    else if (f[0] === "LIMIT" && cur) {
        // v2 (17 Aug): the measured widen boundary -- black side panel from
        // the master's pixels, layer blockers, or the design's own reach
        // (make_safe_limits.py).  backed = drawn artwork sits behind this
        // text and R-V2-5 grows it with the text; backingPad is the DESIGN's
        // padding between EN text and that artwork's right edge.
        cur.maxRight = parseFloat(f[1]) || 0;
        cur.backed = f[2] === "1";
        var lEnR = (f.length > 4) ? parseFloat(f[4]) : 0;
        var lBkR = (f.length > 5) ? parseFloat(f[5]) : 0;
        if (cur.backed && lBkR > 0 && lEnR > 0 && lBkR > lEnR)
            cur.backingPad = lBkR - lEnR;
    }
    else if (f[0] === "ENDLAYER" && cur) { jobs.push(cur); cur = null; }
}

// ---------- apply -----------------------------------------------------------
app.beginSuppressDialogs();
L("PROJECT " + slug + "  lang=" + lang + "  layers=" + jobs.length);
var done = 0, missed = 0, shrunk = 0, floored = 0;
var fitted = [];   // every applied layer, for the per-screen harmonization
function cohortSize(runs) {
    var mx = 0;
    for (var ci = 0; ci < runs.length; ci++)
        if (runs[ci].size > mx) mx = runs[ci].size;
    return Math.round(mx);
}
// ---- R9.2 -- which comps are chapter/section cards, and at what size -------
// Derived from the DESIGN, not from comp names: a chapter card is a screen
// whose whole applied copy is display type (every run >= CHAP_RATIO of the
// composition height).  A content screen always carries body copy, and body
// copy is what fails that test -- which is why the classifier needs no list
// of suffixes and does not care that Coolant calls its essentials card
// "_6-ESSENTIALS" while Pro Racing calls the same card "_3".
//
// The uniform size is the SMALLEST run the card's own EN design uses.  Two
// reasons it is the smallest and not the largest or the mean: no word is ever
// set LARGER than the master set it, so uniformising can never create a new
// overflow, frame overrun or word break; and on every card in the corpus the
// smallest run is also the character-dominant one, so it is the size the card
// already mostly reads at.
function classifyChapters(proj, jobs) {
    var byComp = {}, out = {};
    // A/B switch: AE_NO_CHAPTER=1 reproduces the pre-R9.2 behaviour exactly,
    // which is how the before/after in delivery/_reports/chapter_uniform was
    // measured -- and the rollback lever if the client reads R9.2 differently.
    if ($.getenv("AE_NO_CHAPTER")) return out;
    for (var q = 0; q < jobs.length; q++) {
        if (!byComp[jobs[q].comp]) byComp[jobs[q].comp] = [];
        byComp[jobs[q].comp].push(jobs[q]);
    }
    for (var ck in byComp) {
        if (!byComp.hasOwnProperty(ck)) continue;
        var cmp = findCompByKey(proj, ck);
        if (!cmp) continue;
        var lim = cmp.height * CHAP_RATIO, grp = byComp[ck];
        var uni = 0, display = true;
        for (var g = 0; g < grp.length && display; g++) {
            var rs = grp[g].runs;
            for (var r = 0; r < rs.length; r++) {
                if (rs[r].e <= rs[r].s) continue;
                if (rs[r].size < lim) { display = false; break; }
                if (!uni || rs[r].size < uni) uni = rs[r].size;
            }
        }
        if (display && uni > 0) out[ck] = uni;
    }
    return out;
}

// The whole fit contract, re-asked of a layer that has ALREADY been painted
// at `factor`.  R9.2 hands a chapter card one factor for the whole card, and
// a factor a layer did not choose for itself has to face the same five
// questions its own search did -- hidden rows, EN span, word break, frame
// edge, row count -- or the uniform rule would be a way of BYPASSING the
// contract rather than being checked against it.  Returns "" when clean.
function contractFail(fe, factor) {
    var ly = fe.ly, job = fe.job, t = fe.t;
    var hV = 0, wV = 0;
    try { var rr = ly.sourceRectAtTime(t, false); hV = rr.height; wV = rr.width; }
    catch (e) {}
    var uH = unclippedBoxHeight(ly, t);
    if (uH > 0 && hV > 0 && uH > hV * 1.06 + 4) return "BOXCLIP";
    if (wV > 0 && job.enW > 0 && wV > job.enW * WIDTH_TOL &&
        (!job.box || (fe.capW && wV < fe.boxUsed * 0.95))) return "SHAPEWIDE";
    if (job.box !== null && fe.wordW > 0 && fe.boxUsed > 0 &&
        fe.wordW * factor > fe.boxUsed + 0.5) return "WORDBREAK";
    var edge = frameEdge(ly, t);
    if (edge !== null && edge > fe.fLimit) return "FRAMECLIP";
    if (fe.enLines > 0 && fe.trUnit > 0) {
        var hh = headHeightAt(ly, job.text, job.runs, factor, t);
        var ul = Math.max(1, Math.round(hh / (fe.trUnit * factor)));
        if (ul > fe.enLines) return "ROWSOVER";
    }
    return "";
}

try {
    var proj = app.open(new File(srcPath));

    var chapter = classifyChapters(proj, jobs);
    var chapFlat = {};       // card -> did uniformising actually change type?
    var chapLead = {};       // card -> the leading that goes with that size
    // ONE SIZE MEANS ONE ROW PITCH.  The first version scaled each run's own
    // leading by (uniform / original), which looks right and is not: the
    // master pairs 224 pt with 191 leading (85%, normal for display type) and
    // 125 pt with 125 (100%), so scaling gave that row 125 pt type on a 106
    // pt pitch while its neighbours sat at 125.  ES rendered the acute of
    // ESTA and the tilde of DISENADA touching the row above.  The card takes
    // the leading the MASTER pairs with the size being adopted -- which is
    // also the only pairing verify_rules will accept.
    for (var jl = 0; jl < jobs.length; jl++) {
        var jL = jobs[jl], uL = chapter[jL.comp];
        if (!uL || chapLead[jL.comp] !== undefined) continue;
        for (var rl = 0; rl < jL.runs.length; rl++) {
            var RL = jL.runs[rl];
            if (RL.e <= RL.s || RL.size !== uL) continue;
            chapLead[jL.comp] = RL.leading;     // may legitimately be null=auto
            break;
        }
    }
    for (var jc = 0; jc < jobs.length; jc++) {
        var jj = jobs[jc], uniSz = chapter[jj.comp];
        if (!uniSz) continue;
        var uniLead = chapLead[jj.comp];
        if (uniLead === undefined) uniLead = uniSz;   // master default is 100%
        var changed = false;
        for (var rc2 = 0; rc2 < jj.runs.length; rc2++) {
            var RR = jj.runs[rc2];
            if (RR.size === uniSz && RR.leading === uniLead) continue;
            RR.size = uniSz;
            RR.leading = uniLead;
            changed = true;
        }
        jj.chapter = uniSz;                     // group identity (always)
        if (changed) {
            chapFlat[jj.comp] = uniSz;
            CHAPUNI++;
            rep.push("CHAPTER|" + jj.comp + "|" + jj.index + "|" +
                     uniSz.toFixed(0) + "|" + jj.name.substr(0, 40));
            L("  [chapter] " + jj.comp + "[" + jj.index + "] all runs -> " +
              uniSz.toFixed(0) + " pt (R9.2 one size per section card)");
        }
    }
    // The EN reference is only re-measured at the uniform size for cards this
    // rule ACTUALLY flattened.  A card the designer already set in one size
    // (the client's own reference, ..._10-APPLICATION) must keep the exact
    // measurement path it had before R9.2, or the rule would move layers it
    // was never meant to touch.
    for (var jd = 0; jd < jobs.length; jd++)
        jobs[jd].chapterUni = chapFlat[jobs[jd].comp] || 0;

    for (var j = 0; j < jobs.length; j++) {
        var job = jobs[j];
        var comp = findCompByKey(proj, job.comp);
        if (!comp) { L("  MISS comp " + job.comp); missed++; continue; }
        if (job.index < 1 || job.index > comp.numLayers) {
            L("  MISS index " + job.index + " in " + job.comp); missed++; continue;
        }
        var ly = comp.layer(job.index);
        if (!(ly instanceof TextLayer)) {
            L("  MISS not-text " + job.comp + " [" + job.index + "]"); missed++; continue;
        }
        if (ly.name !== job.name)
            L("  WARN name drift " + job.comp + "[" + job.index + "] '" +
              ly.name + "' != '" + job.name + "'  (project edited since extraction?)");

        // A LOCKED layer silently refuses every property write, so the
        // translation would never land and the render would show English.
        // Unlock it -- the alternative is a defect, not a preserved intent.
        try {
            if (ly.locked) {
                ly.locked = false;
                L("  NOTE unlocked " + job.comp + "[" + job.index + "] " +
                  job.name.substr(0, 30));
            }
        } catch (eLk) {}

        // Silent-paint rescue: when the target layer is switched off and an
        // enabled EN-outline copy paints in its place, swap the visibility --
        // the copy goes dark, the editable layer comes on and takes the
        // translation.  The reveal animation of the outline copy is lost,
        // which is a design compromise; an English heading is a defect.
        // No covering copy found -> leave the layer alone (it may be scratch
        // the EN design never shows); the paint verify below flags it.
        var invisible = false, outlineArt = false;
        try { invisible = (!ly.enabled) || ly.guideLayer; } catch (eIv) {}
        if (invisible) {
            var covers = coveringEnCopies(comp, ly,
                                          job.src !== null ? job.src : job.text);
            for (var ca = 0; ca < covers.length; ca++)
                if (covers[ca].art) outlineArt = true;
            // OUTLINE ARTWORK IS NOT A VISIBILITY PROBLEM.  The visible
            // heading is a stroked set of glyph mask paths (purple draw-on,
            // Glow, Fill) while the hidden text layer is plain white type:
            // enabling it would fix the LANGUAGE and break the LOOK, which
            // the client would reject as fast as the English.  So these are
            // left exactly as the designer built them and reported as
            // blocking PAINTFAIL/OUTLINEART -- the rebuild path (regenerate
            // the glyph masks from the translated text and re-apply the same
            // effect stack) is a separate, deliberate step.
            if (covers.length && !outlineArt) {
                var offNames = [];
                for (var cv = 0; cv < covers.length; cv++) {
                    try {
                        if (covers[cv].ly.locked) covers[cv].ly.locked = false;
                        covers[cv].ly.enabled = false;
                        offNames.push(covers[cv].ly.name);
                    } catch (eCv) {}
                }
                try {
                    if (ly.locked) ly.locked = false;
                    ly.enabled = true;
                    if (ly.guideLayer) ly.guideLayer = false;
                } catch (eEn) {}
                try { invisible = (!ly.enabled) || ly.guideLayer; } catch (eS2) {}
                if (!invisible) {
                    PAINTSWAP++;
                    L("      [PAINTSWAP] " + job.comp + "[" + job.index +
                      "] hidden master enabled; EN cover off: " +
                      offNames.join(", ").substr(0, 90));
                }
            }
        }

        // sample where the text is fully on screen
        var a = Math.max(ly.inPoint, 0), b = Math.min(ly.outPoint, comp.duration);
        var t = (b > a) ? a + (b - a) * 0.5 : a;

        // the designer's box, never widened
        if (job.box !== null) {
            try {
                var p0 = ly.property("Source Text"), td0 = p0.value;
                var bs = td0.boxTextSize;
                if (bs && Math.abs(bs[0] - job.box) > 1) {
                    td0.boxTextSize = [job.box, bs[1]];
                    p0.setValue(td0);
                }
            } catch (eB) {}
        }

        // Measure the English block in this same session; fall back to the
        // inventory's figure only if the live measurement fails.
        // On a chapter card the EN block is measured at the SAME uniform size
        // the translation will take, so every height comparison below judges
        // layout rather than the size flattening R9.2 just applied.
        var uni = job.chapterUni || 0;
        // the leading that goes with that size, so the EN reference is
        // measured on the same row pitch the translation will render at
        var uniLd = (uni && job.runs.length) ? job.runs[0].leading : null;
        var enH = -1;
        if (uni) {
            var enRect = currentBlockRectAtSize(ly, t, uni, uniLd);
            enH = enRect.h;
            // Move the EN-span cap onto the uniformised design as well, so
            // rule 4 keeps meaning "no wider than the approved layout".
            if (enRect.w > 0 && job.enW > 0) job.enW = enRect.w;
        }
        if (enH <= 0) enH = currentBlockHeight(ly, t);
        if (enH <= 0) enH = job.enH;

        // Accent leading: work out, once, which rows need more space than the
        // master's leading gives them, and how much taller that makes the
        // block.  The EN reference is NOT charged for it -- the master has no
        // accents, so measuring the translation against a height that never
        // had to hold one is the same error as charging Russian for Noto Sans
        // being 5% taller than Geogrotesque (LOCALIZATION-RULES appendix).
        var lp = rowLeadPlan(job.text, job.runs, job.src, job.box !== null);
        var plan = lp.spans, leadExtra = lp.extra;
        if (plan.length) {
            ACCLEAD += plan.length;
            L("      [accent-leading] " + job.name.substr(0, 24) + "  " +
              plan.length + " row(s) opened, block +" + leadExtra.toFixed(0) +
              " pt at x1.00");
        }

        // The EN design is the reference: measure where ITS right edge sits
        // BEFORE anything is overwritten.  The frame checks below compare the
        // translation against the comp edge minus our 8 px margin -- but a
        // master that itself runs closer to the edge than that must not
        // condemn its own translation, so the limit relaxes to the EN edge.
        var fLimit = frameLimit(ly);
        var enEdge = frameEdge(ly, t);
        if (enEdge !== null && enEdge > fLimit) fLimit = enEdge + 2;
        // v2 (17 Aug): the MEASURED boundary -- black side panel from the
        // master's pixels, an icon's sweep, the design's reach -- constrains
        // WIDENING ONLY.  First cut applied it to fLimit itself, and the
        // verdict rules then condemned the master's own canvas: a designer's
        // box wider than the EN text's settled extent read as "clipped" at
        // x1.00 (EU 2024 LEGISLATION: master box 1599, limit 975 -> 16 extra
        // shrinks and 4 phantom frame-clips in one project-language).  Extra
        // canvas obeys the boundary; the approved layout is never on trial.
        var wLimit = fLimit;
        if (job.maxRight > 0) {
            var v2lim = job.maxRight;
            if (enEdge !== null && enEdge + 2 > v2lim) v2lim = enEdge + 2;
            if (v2lim < wLimit) wLimit = v2lim;
        }

        // Measure the English first segment BEFORE overwriting the layer, and
        // express it as a LINE COUNT so the comparison survives a font swap.
        // Each side's per-line unit comes from its own text shrunk to a scale
        // where it must be a single line.
        var TINY = 0.2;
        var enLines = 0, trUnit = 0;
        // Measure for EVERY layer (12 Aug round 4): single-segment layers
        // previously got no line count at all -- exactly where translations
        // rendered fewer rows than the EN design.  The head functions now
        // treat "no separator" as "the whole text is the head".
        {
            var enHeadH = currentHeadHeight(ly, t, uni, uniLd);
            var enUnit = currentHeadHeightScaled(ly, t, TINY, uni, uniLd) / TINY;
            enLines = (enHeadH > 0 && enUnit > 0)
                    ? Math.max(1, Math.round(enHeadH / enUnit)) : 0;
            trUnit = headHeightAt(ly, job.text, job.runs, TINY, t) / TINY;
            if ($.getenv("AE_APPLY_DEBUG"))
                L("      [fit] enHeadH=" + enHeadH.toFixed(1) +
                  " enUnit=" + enUnit.toFixed(1) + " enLines=" + enLines +
                  " trUnit=" + trUnit.toFixed(1));
        }

        // Rule R6a -- a one-line title may widen its box rather than shrink.
        //
        // Wrapping is what actually costs type size here: a title that spills
        // onto a second line doubles its block height, and the height rule then
        // buys that back by shrinking the type.  "KEY BENEFITS" fills 1289 of
        // its 1524-unit box, so "BELANGRIJKSTE VOORDELEN" had to fall to 0.56
        // to stay on one line.  Growing the box sideways keeps the type large.
        //
        // Only for layers whose ENGLISH is one line (make_apply decides); a
        // paragraph's column is the approved design and is never touched.  Must
        // run AFTER enH/enLines are measured, since those read the English.
        // Rule R4 comes first: would any single word be too wide for the
        // designer's box?  If so AE will break it, and that outranks both the
        // "is this a one-line title" heuristic and rule R6's no-shrinking, so
        // this layer gets the width and the depth it needs whatever those said.
        // The client's order, from the 10 Aug feedback: widen to keep the word
        // on one row first, and only then reduce size, by as little as possible.
        var wordW = 0, nobreak = false;
        if (job.box !== null) {
            wordW = widestWordWidth(ly, job.text, job.runs, t);
            nobreak = (wordW > job.box + 0.5);
            if ($.getenv("AE_APPLY_DEBUG"))
                L("      [R4] " + job.name.substr(0, 24) + " widestWord=" +
                  wordW.toFixed(1) + " box=" + job.box.toFixed(1) +
                  " break=" + (nobreak ? "YES" : "no"));
        }
        var widenTo = nobreak ? Math.max(job.widen, job.nbWiden) : job.widen;
        var floorF = nobreak ? Math.min(job.minF, job.nbMinF) : job.minF;

        var boxUsed = job.box;
        var v2widened = false;
        if (job.box !== null && widenTo > 1.001 && !nobreak &&
            enLines > 1 && trUnit > 0) {
            // v2 rung 2 for PARAGRAPHS (R-V2-4, Thomas 17 Aug): widen only
            // as far as putting the translation back on the EN design's row
            // count AT FULL SIZE needs, never past the measured boundary
            // (fLimit carries the black panel / blocker / design reach).
            // One-line titles keep the R6a natural-width path below, which
            // is exactly right for them; R4 word-break rescues do too.
            var setWp = function (w) { setBoxWidthOf(ly, w); };
            paint(ly, job.text, job.runs, 1.0, job.src, plan);
            var pTries = 14;
            while (pTries-- > 0) {
                var pH = headHeightAt(ly, job.text, job.runs, 1.0, t);
                var pRows = Math.max(1, Math.round(pH / trUnit));
                if (pRows <= enLines) break;                 // rows restored
                var pE = frameEdge(ly, t);
                if (pE !== null && pE >= wLimit - 2) break;  // at boundary
                if (boxUsed >= job.box * widenTo - 1) break; // allowance out
                boxUsed = Math.min(job.box * widenTo, boxUsed * 1.06);
                setWp(boxUsed);
                paint(ly, job.text, job.runs, 1.0, job.src, plan);
            }
            for (var gp = 0; gp < 12 && boxUsed > job.box; gp++) {
                var pE2 = frameEdge(ly, t);
                if (pE2 === null || pE2 <= wLimit) break;
                // proportional pull-back: the edge scales near-linearly with
                // the box, so aim just inside the boundary instead of
                // stepping blind -- a 69 px window is normal here
                boxUsed = Math.max(job.box,
                                   Math.min(boxUsed * 0.97,
                                            boxUsed * (wLimit / pE2) * 0.995));
                setWp(boxUsed);
                paint(ly, job.text, job.runs, 1.0, job.src, plan);
            }
            if (boxUsed > job.box + 1) {
                v2widened = true;
                WIDENROWS++;
                L("      [widen-rows] " + job.name.substr(0, 24) + "  box " +
                  job.box.toFixed(0) + " -> " + boxUsed.toFixed(0) +
                  " for the EN row count at full size");
            } else {
                setWp(job.box);
                boxUsed = job.box;
            }
        } else if (job.box !== null && widenTo > 1.001) {
            var setW = function (w) { setBoxWidthOf(ly, w); };
            // natural one-line width of the TRANSLATION at full size
            setW(job.box * 8);
            paint(ly, job.text, job.runs, 1.0, job.src, plan);
            var natW = 0;
            try { natW = ly.sourceRectAtTime(t, false).width; } catch (eN) {}
            if (natW > 0) {
                // wide enough for the whole line if the frame allows it, and
                // never narrower than the widest word when R4 is in play
                boxUsed = Math.max(job.box,
                                   Math.min(job.box * widenTo, natW * 1.02));
                if (nobreak) boxUsed = Math.max(boxUsed,
                                                Math.min(job.box * widenTo,
                                                         wordW * 1.02));
                setW(boxUsed);
                // Never off the frame: pull back until the rendered right edge
                // is inside the composition it lives in.
                //
                // This loop has THREE exits and only one of them is success.
                // It used to keep the widened box on the other two, so a title
                // that could not be made to fit was shipped hanging off the
                // frame: FR delivered "HUILE DE COMPETITION DURABLE QU" with
                // the rest of "QUI" past the right edge, on 11 Aug.  The probe
                // is unambiguous -- the guard measured 2055 against a limit of
                // 1912 at its own sample time and widened anyway.
                var fits = false;
                for (var g = 0; g < 12 && boxUsed > job.box; g++) {
                    var edge = frameEdge(ly, t);
                    if (edge === null) { fits = true; break; }   // unmeasurable
                    if (edge <= wLimit) { fits = true; break; }
                    // proportional pull-back (see the paragraph branch)
                    boxUsed = Math.max(job.box,
                                       Math.min(boxUsed * 0.97,
                                                boxUsed * (wLimit / edge) * 0.995));
                    setW(boxUsed);
                }
                if (!fits) {
                    var e2 = frameEdge(ly, t);
                    if (e2 !== null && e2 > wLimit) {
                        // Widening is an optimisation, not a requirement.  The
                        // master's own box is the approved layout and fits by
                        // definition, so fall back to it and let the fit rules
                        // deal with the text -- a wrapped title is a design
                        // compromise, a title off the frame is a defect.
                        setW(job.box);
                        boxUsed = job.box;
                        L("      [FRAMEWARN] " + job.name.substr(0, 24) +
                          "  widening could not fit the boundary (edge " +
                          e2.toFixed(0) + " > " + wLimit.toFixed(0) +
                          "), reverted to the master box " +
                          job.box.toFixed(0));
                    }
                }
                if (boxUsed > job.box + 1)
                    L("      [widen] " + job.name.substr(0, 24) + "  box " +
                      job.box.toFixed(0) + " -> " + boxUsed.toFixed(0));
            } else {
                setW(job.box);
            }
        }

        // With minF = 1.00 (rule R6, first generation) this runs exactly once:
        // measure at full size and, if it does not fit, say so.  Nothing is
        // scaled down and nothing is truncated -- an overflow is a copy
        // question for the client, and the report below is how they see it.
        // Where widening ran out, start below 1.0 rather than searching down to
        // it: box / widestWord is exactly the largest type that keeps the word
        // whole, so this both guarantees R4 and keeps the title as big as it
        // can be, which is what the client asked for.
        // Backing-shape width cap (Thomas, 12 Aug: "when the text doesn't
        // fit the box => shrink").  A translation can sit inside the
        // DESIGNER's text box yet overrun the artwork behind it -- NL
        // COOLANT_8's banner line ran off the red shape because the layout
        // is wider than the shape.  The EN rendered width is the only span
        // the approved design ever showed, so that is the cap.  It applies
        // to box text only while the block renders clear of the box edge
        // (rct.width < boxUsed * 0.95): authored-break lines narrow with the
        // factor there, whereas a soft-wrapped paragraph pins its widest
        // line AT the box edge and re-wraps instead of narrowing, so the
        // cap could never converge on one.  R6a-widened titles are exempt --
        // widening exists precisely to let a one-line title exceed the EN
        // span where the frame allows.  Point text needs no gate: it never
        // wraps, so its width always scales with the factor (rule below).
        // v2: a BACKED layer is exempt from the EN-span cap -- its artwork
        // grows with the text (R-V2-5, growBacking below) instead of the
        // text shrinking to the artwork.
        var capW = (job.box !== null && job.enW > 0 && boxUsed <= job.box + 1 &&
                    !job.backed);

        function enHAllow(f) { return enH * HEIGHT_TOL + leadExtra * f; }

        var startF = 1.0;
        if (nobreak && wordW > 0 && boxUsed > 0)
            startF = Math.min(1.0, (boxUsed / wordW) * 0.995);
        // The R4 word-whole cap OUTRANKS the size floor (fit contract rule 1:
        // a broken word is invisible text).  When box/widestWord puts the cap
        // BELOW the floor -- routine in Russian, where one word can be 2.4x
        // the box -- the search range [startF..floorF] is empty; the old code
        // then fell back to painting at floorF, ABOVE the cap, and AE broke
        // the word one letter from its end (UHPD_1-PURPOSE RU shipped
        // "...РОВАННЫ / Е").  The floor yields to the cap, never the reverse.
        var searchFloor = Math.min(floorF, startF);
        var chosen = 0, fonts = [], usedLines = 0, rowFloor = 0;
        for (var fct = startF; fct >= searchFloor - 0.001; fct -= STEP) {
            fonts = paint(ly, job.text, job.runs, fct, job.src, plan);
            var okLines = true;
            if (enLines > 0 && trUnit > 0) {
                var hH = headHeightAt(ly, job.text, job.runs, fct, t);
                usedLines = Math.max(1, Math.round(hH / (trUnit * fct)));
                if ($.getenv("AE_APPLY_DEBUG"))
                    L("      [fit] x" + fct.toFixed(2) + " headH=" + hH.toFixed(1) +
                      " lines=" + usedLines + "/" + enLines);
                // Two-sided row rule (Thomas, 14 Aug): "the original EN version
                // had 4 text lines in the first paragraph however the ES only
                // used 3 while making the text way smaller."  Shrinking
                // RE-WRAPS, and the old test rejected only MORE rows than EN,
                // so the search could sail straight through the designer's row
                // count: each step down packs more characters onto a line until
                // a row disappears, the block finally clears the EN height, and
                // that candidate is accepted -- smaller type AND a hole where
                // the English has text.  ES PRO RACING _2 landed x0.68, 3 rows
                // against EN's 4, its block 76 px SHORTER than the design.
                //
                // The floor is the rows the translation takes at FULL size,
                // capped at EN's: a genuinely shorter translation keeps its own
                // (it is never padded up to EN's), while a longer one must stop
                // exactly ON EN's instead of shrinking through it.
                if (!rowFloor) rowFloor = Math.min(usedLines, enLines);
                if (usedLines > enLines || usedLines < rowFloor) okLines = false;
            }
            var rct = ly.sourceRectAtTime(t, false);
            var h = rct.height;
            // Width rule, point text only: box text is width-bound by its box
            // (and R6a may widen that box on purpose), but point text grows
            // sideways with constant height, straight out of a matte.
            var wOK = true;
            // v2: a BACKED point label is exempt -- its artwork grows with
            // it (R-V2-5), so EN-span width is no longer the boundary.
            if (!job.box && job.enW > 0 && !job.backed)
                wOK = (rct.width <= job.enW * WIDTH_TOL);
            if (capW && rct.width > job.enW * WIDTH_TOL &&
                rct.width < boxUsed * 0.95)
                wOK = false;
            // Box overflow rule (12 Aug round 5): reject any candidate that
            // HIDES rows.  Detector is clipped-vs-unclipped VARIANCE, not raw
            // box height -- descenders poke past the box on layers that show
            // every word, so a box-height test over-shrinks; a dropped LINE
            // makes the unclipped rect taller than the visible one by at
            // least a line height, which 6%+4px separates cleanly.
            var boxOK = true;
            if (job.box !== null) {
                var uH = unclippedBoxHeight(ly, t);
                if (uH > 0 && h > 0 && uH > h * 1.06 + 4) boxOK = false;
            }
            if ($.getenv("AE_APPLY_DEBUG"))
                L("      [fit] x" + fct.toFixed(2) + " h=" + h.toFixed(1) +
                  "/EN " + enH.toFixed(1) + " w=" + rct.width.toFixed(1) +
                  "/EN " + job.enW.toFixed(1) + " box=" + boxUsed +
                  " okLines=" + okLines + " wOK=" + wOK + " boxOK=" + boxOK +
                  " capW=" + capW);
            if (okLines && wOK && boxOK && (!enH || h <= enHAllow(fct))) { chosen = fct; break; }
        }
        var over = false;
        if (!chosen) {
            chosen = searchFloor;
            fonts = paint(ly, job.text, job.runs, chosen, job.src, plan);
            over = true;
            floored++;
        } else if (chosen < 0.999) shrunk++;

        // Box-clip + row rescue (Thomas, 12 Aug): a clipped headline is never
        // shippable, and a shrunk block must land on the EN design's rows --
        // fit OUTRANKS the size floor.  Keep shrinking below floorF, to an
        // absolute legibility stop, until (a) no row is hidden below the box
        // (clipped-vs-unclipped variance) and (b) the row count is not above
        // the EN example's.  Residual hiding is a blocking warn; residual
        // row overage falls through to the ROWWARN gate below.
        var frFloor = frameFloorOf(job.runs), deepFrame = false;
        if (job.box !== null || job.enW > 0) {
            // 60, not 40: R9.3 lets the search run from 1.00 down to 0.20
            // (20 steps) and the box-narrowing branch can spend 8 more before
            // a single size step is taken.
            var guard = 60, rescued = false;
            while (guard-- > 0) {
                var hV = 0, wV = 0;
                try { var rV = ly.sourceRectAtTime(t, false);
                      hV = rV.height; wV = rV.width; } catch (eV) {}
                var uH2 = unclippedBoxHeight(ly, t);
                var hidden = (uH2 > 0 && hV > 0 && uH2 > hV * 1.06 + 4);
                var wideBad = false;
                if (wV > 0 && job.enW > 0 && wV > job.enW * WIDTH_TOL)
                    wideBad = (!job.box && !job.backed) ||
                              (capW && wV < boxUsed * 0.95);
                var rowsOver = false, rowsUnder = false;
                if (enLines > 0 && trUnit > 0) {
                    var hh2 = headHeightAt(ly, job.text, job.runs, chosen, t);
                    usedLines = Math.max(1, Math.round(hh2 / (trUnit * chosen)));
                    rowsOver = usedLines > enLines;
                    rowsUnder = (rowFloor > 0 && usedLines < rowFloor);
                }
                // Height rule (Thomas, 14 Aug): "the bullet points have overlap
                // with the first paragraph."  The FIRST search tests the block
                // against the EN height; this loop never did -- so a layer the
                // search could not satisfy is painted at searchFloor and
                // arrives here with its overflow INTACT, and nothing ever pulls
                // it back.  ES E-PULSE FLUID_4 finished 292 px against the
                // English 186 and printed over the bullet list beneath it.
                // Same test as the search, so the two agree on what "fits".
                var tallBad = (enH > 0 && hV > 0 && hV > enHAllow(chosen));
                // Frame rule (13 Aug): the widen-time guard checks the
                // FULL-SIZE paint, but the fit factor re-wraps box text and a
                // re-wrapped line can end nearer the box edge -- DE's purpose
                // headline measured 1971 against a 1912 limit with every
                // apply check green.  So the FINAL paint is what the frame is
                // measured on, here in the rescue loop and once more below.
                var feR = frameEdge(ly, t);
                var frameBad = (feR !== null && feR > fLimit);
                // Word rule: the R4 cap guarantees words whole only at the
                // factor it computed; box narrowing (below) or a floor above
                // the cap can re-break them.  Linear width scaling makes the
                // test exact: wordW * factor vs the box in use.
                var wordBad = (job.box !== null && wordW > 0 && boxUsed > 0 &&
                               wordW * chosen > boxUsed + 0.5);
                if (!hidden && !rowsOver && !tallBad &&
                    !wideBad && !frameBad && !wordBad) break;
                // rowsUnder must NEVER be a reason to keep going.  This loop
                // only ever SHRINKS, and shrinking cannot add a row back -- it
                // re-wraps and takes one away.  Listing it beside the other
                // faults sent every unsatisfiable layer to the floor: ES PRO
                // RACING _2 went from x0.68 at 3 rows to x0.36 at 2, type at
                // barely a third of the design.  It is a STOP condition, and
                // the look-ahead below is what enforces it.
                //
                // Rows outrank height (Thomas, 14 Aug: "make sure the ES
                // follows the 4 lines of the EN version"), so before spending
                // another step, check what that step would cost: if it re-wraps
                // the head below the row floor, stop and let the gate report a
                // block that is merely too tall.  Skipped only for the three
                // faults that outrank rows -- a hidden row, a word off frame,
                // a broken word -- because those are invisible text, and
                // invisible text is worse than a wrong row count.
                if (!hidden && !frameBad && !wordBad &&
                    rowFloor > 0 && trUnit > 0) {
                    var nf = chosen - STEP;
                    var hhN = headHeightAt(ly, job.text, job.runs, nf, t);
                    if (Math.max(1, Math.round(hhN / (trUnit * nf))) < rowFloor)
                        break;
                }
                // A frame overrun on a WIDENED box narrows the box first: the
                // master's own box sits inside the frame by definition, so
                // pulling back toward it removes the off-frame canvas without
                // spending type size.
                if (frameBad && job.box !== null && boxUsed > job.box + 1) {
                    boxUsed = Math.max(job.box, boxUsed * 0.92);
                    setBoxWidthOf(ly, boxUsed);
                    fonts = paint(ly, job.text, job.runs, chosen, job.src, plan);
                    rescued = true;
                    continue;
                }
                // R9.3 (Wolf Oil, 13 Aug): "some words seem to go off screen
                // and this should never be the case.  I am fine to reduce
                // font size to ensure it always fits the screen."  So when
                // the frame edge is what is still wrong, the standing 0.35
                // stop yields to the deeper frame floor -- and only then.
                // Everything else keeps 0.35, so no layer that was already
                // good gets smaller because of this rule.
                var stopAt = frameBad ? frFloor : FIT_FLOOR;
                if (chosen - STEP < stopAt) break;
                chosen -= STEP;
                if (frameBad && chosen < FIT_FLOOR - 0.001) deepFrame = true;
                fonts = paint(ly, job.text, job.runs, chosen, job.src, plan);
                rescued = true;
            }
            var hV3 = 0, wV3 = 0;
            try { var rV3 = ly.sourceRectAtTime(t, false);
                  hV3 = rV3.height; wV3 = rV3.width; } catch (eV3) {}
            var uH3 = unclippedBoxHeight(ly, t);
            var wide3 = false;
            if (wV3 > 0 && job.enW > 0 && wV3 > job.enW * WIDTH_TOL)
                wide3 = (!job.box && !job.backed) ||
                        (capW && wV3 < boxUsed * 0.95);
            if (wide3) {
                SHAPEWIDE++;
                rep.push("SHAPEWIDE|" + job.comp + "|" + job.index + "|" +
                         wV3.toFixed(0) + "|" + job.enW.toFixed(0) + "|" +
                         chosen.toFixed(2) + "|" + job.name.substr(0, 40));
            }
            if (uH3 > 0 && hV3 > 0 && uH3 > hV3 * 1.06 + 4) {
                BOXCLIP++;
                rep.push("BOXCLIP|" + job.comp + "|" + job.index + "|" +
                         uH3.toFixed(0) + "|" + hV3.toFixed(0) + "|" +
                         chosen.toFixed(2) + "|" + job.name.substr(0, 40));
            } else if (rescued) {
                L("      [boxfit] shrunk to x" + chosen.toFixed(2) +
                  (chosen < floorF - 0.001 ? " (below floor by mandate)" : "") +
                  " -- whole text inside the EN design's space");
            }
            // R-V2-5: the artwork behind a backed layer follows the text.
            if (job.backed) {
                var gres = growBacking(ly, t, job);
                if (gres === "grown") {
                    BOXGROWN++;
                    L("      [boxgrow] " + job.name.substr(0, 24) +
                      "  backing widened, design padding kept");
                } else if (gres !== null) {
                    // could not grow: the text may overrun the artwork, and
                    // that is exactly what SHAPEWIDE gates, so report it as
                    // one rather than inventing a new failure the delivery
                    // gate does not know.
                    SHAPEWIDE++;
                    rep.push("SHAPEWIDE|" + job.comp + "|" + job.index +
                             "|0|0|" + chosen.toFixed(2) + "|" +
                             job.name.substr(0, 28) + " (grow failed: " +
                             gres + ")");
                }
            }
            if (deepFrame) {
                FRAMEDEEP++;
                L("      [framefit] " + job.name.substr(0, 24) + " taken to x" +
                  chosen.toFixed(2) + " (below the " + FIT_FLOOR.toFixed(2) +
                  " floor, R9.3 frame floor " + frFloor.toFixed(2) +
                  " = " + (minRunSize(job.runs) * frFloor).toFixed(0) +
                  " px) to stay inside the frame");
            }
            var fe3 = frameEdge(ly, t);
            if (fe3 !== null && fe3 > fLimit) {
                // R9.3 makes this BLOCKING, not advisory: the client said a
                // word off screen "should never be the case", and the floor
                // has already yielded as far as it is allowed to.  apply_all
                // turns frame-clipped>0 into a PROBLEM and gate_filter holds
                // the comp, so nothing here can reach a render queue.
                FRAMECLIP++;
                rep.push("FRAMECLIP|" + job.comp + "|" + job.index + "|" +
                         fe3.toFixed(0) + "|" + fLimit.toFixed(0) + "|" +
                         chosen.toFixed(2) + "|" + job.name.substr(0, 40) +
                         "|floor" + frFloor.toFixed(2));
            }
            if (job.box !== null && wordW > 0 && boxUsed > 0 &&
                wordW * chosen > boxUsed + 0.5) {
                WORDBRK++;
                rep.push("WORDBREAK|" + job.comp + "|" + job.index + "|" +
                         (wordW * chosen).toFixed(0) + "|" + boxUsed.toFixed(0) +
                         "|" + chosen.toFixed(2) + "|" + job.name.substr(0, 40));
            }
        }

        var hFinal = 0;
        try { hFinal = ly.sourceRectAtTime(t, false).height; } catch (eH) {}
        // Gate check (Thomas, 12 Aug round 4): the translation must occupy
        // the SAME visual rows as the EN design.  Two detectors: the exact
        // headOne line count where it exists, and for every other layer the
        // factor-normalised height -- a block at under 60% of the EN height
        // has lost at least one whole row (the E-PULSE list rendered 1 row
        // where EN wraps 2).  More rows than EN is already OVERFLOW.
        var rowBad = false;
        if (enLines > 0 && usedLines > 0 && usedLines !== enLines) rowBad = true;
        var normH = (chosen > 0.01) ? hFinal / chosen : hFinal;
        // A one-line count disagreement with the rendered height matching the
        // EN block within 8% is unit rounding, not a missing row (validation
        // 12 Aug: 5-vs-6 lines at 258px == EN's 258px).
        if (rowBad && enH > 0 && hFinal > 0 &&
            Math.abs(normH - enH) <= enH * 0.08 &&
            Math.abs(usedLines - enLines) <= 1) rowBad = false;
        if (!rowBad && enH > 0 && hFinal > 0 && normH < enH * 0.6) rowBad = true;
        // Repair before warning: force the EN row count, accept only if the
        // repainted block lands inside the EN height envelope, else revert.
        if (rowBad && !over && enLines > 1 && usedLines > 0 &&
            usedLines < enLines && enLines <= 6) {
            var fixedText = forceRows(job.text, enLines);
            if (fixedText) {
                fonts = paint(ly, fixedText, job.runs, chosen, job.src, plan);
                var h3 = 0;
                try { h3 = ly.sourceRectAtTime(t, false).height; } catch (e3) {}
                var n3 = (chosen > 0.01) ? h3 / chosen : h3;
                if (enH > 0 && n3 >= enH * 0.68 && n3 <= enH * 1.25) {
                    job.text = fixedText;
                    hFinal = h3;
                    rowBad = false;
                    ROWFIX++;
                } else {
                    fonts = paint(ly, job.text, job.runs, chosen, job.src, plan);
                    try { hFinal = ly.sourceRectAtTime(t, false).height; }
                    catch (e4) {}
                }
            }
        }
        if (rowBad) {
            ROWMISS++;
            rep.push("ROWWARN|" + job.comp + "|" + job.index + "|" +
                     (usedLines || 0) + "|" + (enLines || 0) + "|" +
                     hFinal.toFixed(0) + "|" + enH.toFixed(0) + "|" +
                     job.name.substr(0, 40));
        }
        if (over) {
            if (enLines > 0 && trUnit > 0) {
                var hH2 = headHeightAt(ly, job.text, job.runs, chosen, t);
                usedLines = Math.max(1, Math.round(hH2 / (trUnit * chosen)));
            }
            // Machine-readable, so make_overflow_report.py can turn the run
            // into one list the client can act on.
            rep.push("OVERFLOW|" + job.comp + "|" + job.index + "|" + job.name +
                     "|" + usedLines + "|" + enLines +
                     "|" + hFinal.toFixed(1) + "|" + enH.toFixed(1) +
                     "|" + String(job.text).replace(/[\r\n\x03]/g, " / "));
        }
        // Wall-1 paint verify (13 Aug): the report may never again claim
        // success for text that cannot reach the screen.  Two honest
        // signals, checked AFTER everything above has painted: the layer
        // must be on (enabled, not a guide), and the committed sourceText
        // must read back as the translation.  Keyframed layers are exempt
        // from the readback (paint replaces only keys matching the EN
        // source and already NOTEs the rest).
        // R9.6 audit -- blocking, like FRAMECLIP and WORDBREAK.  89% of the
        // deliverable comps carry an accented capital in some language, so a
        // spacing regression that shows in one language only must fail the
        // gate rather than wait to be noticed in a frame.
        var rg = rowGapAudit(ly, job, chosen);
        if (rg && rg.gap < rg.want - 0.02) {
            ROWGAP++;
            rep.push("ROWGAP|" + job.comp + "|" + job.index + "|" +
                     rg.gap.toFixed(3) + "|" + rg.want.toFixed(3) + "|" +
                     rg.row + "|" + job.name.substr(0, 40));
        }

        var whyFail = "";
        try {
            if ((!ly.enabled) || ly.guideLayer)
                whyFail = outlineArt
                    ? "OUTLINEART - visible heading is glyph masks, not text; " +
                      "needs outline rebuild"
                    : "layer hidden - EN copy renders instead";
        } catch (ePf) {}
        if (!whyFail) {
            try {
                var pvfy = ly.property("Source Text");
                if (pvfy.numKeys === 0 &&
                    String(pvfy.value.text) !== job.text)
                    whyFail = "sourceText readback mismatch";
            } catch (ePr) {}
        }
        if (whyFail) {
            PAINTFAIL++;
            rep.push("PAINTFAIL|" + job.comp + "|" + job.index + "|" + whyFail +
                     "|" + job.name.substr(0, 40));
        }
        L((over ? "  OVER  " : "  ") +
          job.comp + "[" + job.index + "] " + job.name.substr(0, 26) +
          (nobreak ? "  [R4 word " + wordW.toFixed(0) + " > box " +
                     job.box.toFixed(0) + " -> " + boxUsed.toFixed(0) +
                     ", cap x" + startF.toFixed(2) + "]" : "") +
          "  x" + chosen.toFixed(2) + "  h=" + hFinal.toFixed(0) +
          "/EN " + enH.toFixed(0) +
          (over ? "  lines=" + usedLines + "/" + enLines : "") +
          "  " + fonts.join(","));
        // R9.2: on a chapter card the cohort is the CARD, not the card's
        // size classes -- every part of one section screen takes one factor.
        // (After the uniformising pass above the size classes have collapsed
        // anyway; keying it explicitly keeps the intent readable and holds
        // even if a card ever mixes two sizes again.)
        fitted.push({ ly: ly, job: job, chosen: chosen, fLimit: fLimit,
                      plan: plan,
                      t: t, boxUsed: boxUsed, wordW: wordW, capW: capW,
                      enLines: enLines, trUnit: trUnit, enH: enH,
                      frFloor: frFloor,
                      cohort: job.chapter ? job.comp + "|CHAPTER"
                                          : job.comp + "|" + cohortSize(job.runs) });
        done++;
    }

    // Wolf Oil rule v3 (Thomas, 12 Aug): when any text on a screen must
    // shrink, ALL text of that screen's size-cohort takes the same factor,
    // so type sizes stay consistent within the video and highlighted words
    // stay proportionally larger than body words.  Cohorts are keyed on the
    // master's dominant run size, so a shrunk body never drags the title
    // down with it (titles keep their own cohort).
    var byCohort = {};
    for (var f2 = 0; f2 < fitted.length; f2++) {
        var fe = fitted[f2];
        if (!byCohort[fe.cohort]) byCohort[fe.cohort] = [];
        byCohort[fe.cohort].push(fe);
    }
    var harmonized = 0;
    for (var ck in byCohort) {
        if (!byCohort.hasOwnProperty(ck)) continue;
        var grp = byCohort[ck], mn = 1.0;
        for (var g1 = 0; g1 < grp.length; g1++)
            if (grp[g1].chosen < mn) mn = grp[g1].chosen;

        // ---- R9.2: a chapter card is fitted AS A GROUP -------------------
        // One factor for the whole card -- the smallest any part needs --
        // and then the group factor is put back through the contract.  If a
        // part fails at it, the whole card shrinks another step together, so
        // the card can never end up with two sizes again on the way out.
        if (ck.indexOf("|CHAPTER") > 0) {
            var frG = FIT_FLOOR;
            for (var q1 = 0; q1 < grp.length; q1++)
                if (grp[q1].frFloor < frG) frG = grp[q1].frFloor;
            var guardG = 60, why = "", whoIdx = 0;
            while (guardG-- > 0) {
                for (var q2 = 0; q2 < grp.length; q2++)
                    paint(grp[q2].ly, grp[q2].job.text, grp[q2].job.runs, mn,
                          grp[q2].job.src, grp[q2].plan);
                why = "";
                for (var q3 = 0; q3 < grp.length; q3++) {
                    var w3 = contractFail(grp[q3], mn);
                    if (w3) { why = w3; whoIdx = q3; break; }
                }
                if (!why) break;
                var stopG = (why === "FRAMECLIP") ? frG : FIT_FLOOR;
                if (mn - STEP < stopG) break;
                mn -= STEP;
            }
            for (var q4 = 0; q4 < grp.length; q4++) {
                if (grp[q4].chosen > mn + 0.001) harmonized++;
                grp[q4].chosen = mn;
            }
            L("  [chapter] " + grp[0].job.comp + "  one size x" +
              mn.toFixed(2) + " across " + grp.length + " part(s)" +
              (why ? "  UNRESOLVED " + why + " on part " +
                     grp[whoIdx].job.index : ""));
            if (why) {
                if (why === "FRAMECLIP") {
                    FRAMECLIP++;
                    rep.push("FRAMECLIP|" + grp[whoIdx].job.comp + "|" +
                             grp[whoIdx].job.index + "|-|" +
                             grp[whoIdx].fLimit.toFixed(0) + "|" +
                             mn.toFixed(2) + "|" +
                             grp[whoIdx].job.name.substr(0, 40) + "|chapter");
                } else if (why === "BOXCLIP") {
                    BOXCLIP++;
                    rep.push("BOXCLIP|" + grp[whoIdx].job.comp + "|" +
                             grp[whoIdx].job.index + "|-|-|" + mn.toFixed(2) +
                             "|" + grp[whoIdx].job.name.substr(0, 40) +
                             "|chapter");
                } else if (why === "SHAPEWIDE") {
                    SHAPEWIDE++;
                    rep.push("SHAPEWIDE|" + grp[whoIdx].job.comp + "|" +
                             grp[whoIdx].job.index + "|-|" +
                             grp[whoIdx].job.enW.toFixed(0) + "|" +
                             mn.toFixed(2) + "|" +
                             grp[whoIdx].job.name.substr(0, 40) + "|chapter");
                } else if (why === "WORDBREAK") {
                    WORDBRK++;
                    rep.push("WORDBREAK|" + grp[whoIdx].job.comp + "|" +
                             grp[whoIdx].job.index + "|-|" +
                             grp[whoIdx].boxUsed.toFixed(0) + "|" +
                             mn.toFixed(2) + "|" +
                             grp[whoIdx].job.name.substr(0, 40) + "|chapter");
                } else {
                    ROWMISS++;
                    rep.push("ROWWARN|" + grp[whoIdx].job.comp + "|" +
                             grp[whoIdx].job.index + "|-|" +
                             grp[whoIdx].enLines + "|-|" +
                             grp[whoIdx].enH.toFixed(0) + "|" +
                             grp[whoIdx].job.name.substr(0, 40) + "|chapter");
                }
            }
            continue;
        }

        for (var g2 = 0; g2 < grp.length; g2++) {
            if (grp[g2].chosen > mn + 0.001) {
                paint(grp[g2].ly, grp[g2].job.text, grp[g2].job.runs, mn,
                      grp[g2].job.src, grp[g2].plan);
                harmonized++;
                // A lower factor re-wraps box text and the widest line can
                // move RIGHT (the same mechanism the rescue loop guards), so
                // the frame is re-checked after every harmonization repaint.
                var lyH = grp[g2].ly;
                var aH = 0, bH = 0, tH = 0;
                try {
                    aH = Math.max(lyH.inPoint, 0);
                    bH = Math.min(lyH.outPoint, lyH.containingComp.duration);
                    tH = (bH > aH) ? aH + (bH - aH) * 0.5 : aH;
                } catch (eTh) {}
                var feH = frameEdge(lyH, tH);
                if (feH !== null && feH > grp[g2].fLimit) {
                    FRAMECLIP++;
                    rep.push("FRAMECLIP|" + grp[g2].job.comp + "|" +
                             grp[g2].job.index + "|" + feH.toFixed(0) + "|" +
                             grp[g2].fLimit.toFixed(0) + "|" + mn.toFixed(2) +
                             "|" + grp[g2].job.name.substr(0, 40) +
                             "|harmonized");
                }
            }
        }
    }
    if (harmonized)
        L("  harmonized " + harmonized + " layer(s) down to their " +
          "screen cohort's shrink factor");
    // Clear any render-queue items inherited from earlier scripted renders,
    // so a batch render cannot pick up stale queue entries.
    try {
        var rqOld = app.project.renderQueue, nOld = rqOld.numItems;
        while (rqOld.numItems > 0) rqOld.item(1).remove();
        if (nOld) L("  cleared " + nOld + " stale render-queue item(s)");
    } catch (eQ) {}

    var dst = new File(dstPath.replace(/\.aep$/i, "") + "__fit.aep");
    if (dst.exists) dst.remove();
    proj.save(dst);
    L("SAVED " + dst.fsName + "  exists=" + dst.exists);
} catch (e) {
    L("FATAL " + e.toString() + (e.line ? " @line " + e.line : ""));
}
app.endSuppressDialogs(false);
// "overflow" is the count that matters while shrinking is disabled: layers that
// do not fit at 100%.  It is deliberately not called "at-floor" any more --
// there is no floor to sit on when the search cannot move.
L("SUMMARY applied=" + done + " missed=" + missed +
  " shrunk=" + shrunk + " overflow=" + floored +
  " font-substituted=" + SUBST + " row-mismatch=" + ROWMISS +
  " row-forced=" + ROWFIX + " box-clipped=" + BOXCLIP +
  " shape-wide=" + SHAPEWIDE + " frame-clipped=" + FRAMECLIP +
  " widen-rows=" + WIDENROWS + " box-grown=" + BOXGROWN +
  " word-broken=" + WORDBRK + " paint-failed=" + PAINTFAIL +
  " paint-swapped=" + PAINTSWAP + " chapter-uniform=" + CHAPUNI +
  " frame-deep-shrunk=" + FRAMEDEEP + " accent-leading=" + ACCLEAD +
  " row-gap=" + ROWGAP);
if (BOXCLIP > 0)
    L("BOXWARN " + BOXCLIP + " box-text layer(s) still clip their copy after " +
      "the fit rescue -- see BOXCLIP| lines above.  Do not ship this output.");
if (SHAPEWIDE > 0)
    L("SHAPEWARN " + SHAPEWIDE + " single-line box layer(s) still wider than " +
      "the EN span after the rescue -- text can overrun backing artwork.  " +
      "See SHAPEWIDE| lines above.  Do not ship this output.");
if (ROWMISS > 0)
    L("ROWWARN " + ROWMISS + " layer(s) do not occupy the EN design's rows " +
      "-- see ROWWARN| lines above.  Do not ship this output.");
if (SUBST > 0)
    L("FONTWARN " + SUBST + " run(s) did not get the font asked for -- names " +
      "marked with '!' above.  Install the font SYSTEM-WIDE and re-run; do " +
      "not ship this output.");
if (FRAMECLIP > 0)
    L("FRAMEWARN " + FRAMECLIP + " layer(s) still render past the comp frame " +
      "edge after the rescue -- see FRAMECLIP| lines above.  BLOCKING under " +
      "R9.3 (Wolf Oil, 13 Aug: text off screen \"should never be the case\"): " +
      "the floor has already yielded to " + FRAME_MIN_FIT.toFixed(2) +
      " and the copy still does not fit.  Do not ship this output.");
if (WORDBRK > 0)
    L("WORDWARN " + WORDBRK + " layer(s) hold a word wider than the box in " +
      "use -- AE will break it mid-word.  See WORDBREAK| lines above.  Do " +
      "not ship this output.");
if (ROWGAP > 0)
    L("ROWGAPWARN " + ROWGAP + " row(s) still sit closer to the row above " +
      "than the EN design's own rows do -- accented capitals reach above the " +
      "cap height the master's leading was drawn for (R9.6).  See ROWGAP| " +
      "lines above.  Do not ship this output.");
if (PAINTFAIL > 0)
    L("PAINTWARN " + PAINTFAIL + " layer(s) took a translation that cannot " +
      "reach the screen (hidden layer or uncommitted text) -- see PAINTFAIL| " +
      "lines above.  The render would show ENGLISH.  Do not ship this output.");
REPORT.encoding = "UTF-8"; REPORT.open("w");
REPORT.write(rep.join("\n")); REPORT.close();
app.quit();
