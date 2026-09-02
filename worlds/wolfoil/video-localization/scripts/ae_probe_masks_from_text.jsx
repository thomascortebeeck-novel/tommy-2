// ae_probe_masks_from_text.jsx — FEASIBILITY TEST, writes nothing.
//
// The outlined headings are white solids carrying one MASK PER GLYPH, made by
// AE's Layer > Create > "Create Masks from Text" (the layer names the designer
// left behind -- "<text> Outlines" -- are that command's own naming).  To
// rebuild such a heading in another language we need the same operation from
// script.  It is a MENU command, not an API call, so the only question that
// matters is whether findMenuCommandId + executeCommand work in a headless
// `-m -noui` session.
//
// This opens the project, duplicates an existing heading text layer IN
// MEMORY, sets Latin then Cyrillic test copy, runs the command, and reports
// what came back.  The project is closed WITHOUT saving.
//
// Env: AE_PROBE_PROJECT, AE_PROBE_COMP, AE_PROBE_INDEX (text layer to clone)
// Out: inventory/_masks_from_text_probe.json
// Run: AfterFX.exe -m -noui -r <this file>

var SCRIPT_DIR = new File($.fileName).parent;
var BASE = SCRIPT_DIR.parent;
var PROJ = $.getenv("AE_PROBE_PROJECT");
var WANT = $.getenv("AE_PROBE_COMP");
var IDX = parseInt($.getenv("AE_PROBE_INDEX") || "4", 10);
var OUT = new File(BASE.fsName + "/inventory/_masks_from_text_probe.json");

function jstr(s) {
    s = String(s); var o = '"';
    for (var i = 0; i < s.length; i++) {
        var ch = s.charAt(i), c = s.charCodeAt(i);
        if (ch === '"') o += '\\"';
        else if (ch === '\\') o += '\\\\';
        else if (c < 32 || c > 126) {
            var h = c.toString(16); while (h.length < 4) h = "0" + h;
            o += "\\u" + h;
        } else o += ch;
    }
    return o + '"';
}
var recs = [];
function note(k, v) { recs.push(jstr(k) + ":" + v); }

app.beginSuppressDialogs();
var proj = null;
try {
    proj = app.open(new File(PROJ));
    var comp = null;
    for (var i = 1; i <= proj.numItems; i++) {
        var it = proj.item(i);
        if (it instanceof CompItem && it.name === WANT) { comp = it; break; }
    }
    if (!comp) throw new Error("comp not found: " + WANT);

    var cmdId = -1;
    try { cmdId = app.findMenuCommandId("Create Masks from Text"); } catch (eF) {}
    note("menuCommandId", cmdId);

    var src = comp.layer(IDX);
    note("srcLayer", jstr(src.name));
    note("srcIsText", (src instanceof TextLayer) ? "true" : "false");

    // Two probes: Latin (Geogrotesque, the brand face) and Cyrillic (Noto Sans,
    // the RU face) -- the second decides whether RU can take the same route.
    var cases = [
        { tag: "latin", text: "UITSTEKENDE CORROSIEBESCHERMING", font: null },
        { tag: "cyrillic", text: "ПРЕВОСХО" +
                                 "ДНАЯ ЗАЩИ" +
                                 "ТА", font: "NotoSans-SemiBold" }
    ];
    var results = [];
    for (var c = 0; c < cases.length; c++) {
        var before = comp.numLayers;
        var dup = src.duplicate();
        dup.enabled = true;
        var made = null, err = "";
        try {
            var p = dup.property("Source Text"), td = p.value;
            td.text = cases[c].text;
            p.setValue(td);
            if (cases[c].font) {
                var td2 = p.value;
                td2.characterRange(0, cases[c].text.length).font = cases[c].font;
                p.setValue(td2);
            }
            // the command acts on the SELECTION
            for (var s = 1; s <= comp.numLayers; s++) comp.layer(s).selected = false;
            dup.selected = true;
            if (cmdId > 0) app.executeCommand(cmdId);
        } catch (eX) { err = eX.toString(); }
        // anything new in the comp?
        var newLayers = [];
        for (var n = 1; n <= comp.numLayers; n++) {
            var ly = comp.layer(n);
            if (ly === dup) continue;
            var mk = 0, mn = [];
            try {
                var mg = ly.property("ADBE Mask Parade");
                mk = mg.numProperties;
                for (var m = 1; m <= Math.min(mk, 8); m++) mn.push(jstr(mg.property(m).name));
            } catch (eM) {}
            if (mk > 0 && /OUTLINE/i.test(ly.name)) {
                var isSolid = "unknown", fontLoc = "";
                try {
                    isSolid = (ly.source && ly.source.mainSource instanceof SolidSource)
                              ? "solid" : "other";
                } catch (eS) {}
                newLayers.push("{" + '"name":' + jstr(ly.name.substring(0, 60)) +
                               ',"index":' + n + ',"kind":' + jstr(isSolid) +
                               ',"masks":' + mk + ',"maskNames":[' + mn.join(",") + "]}");
                made = ly;
            }
        }
        results.push("{" + '"case":' + jstr(cases[c].tag) +
                     ',"layersBefore":' + before +
                     ',"layersAfter":' + comp.numLayers +
                     ',"error":' + jstr(err) +
                     ',"outlineLayers":[' + newLayers.join(",") + "]}");
        // undo our in-memory mess so the next case starts clean
        try { if (made) made.remove(); } catch (eR) {}
        try { dup.remove(); } catch (eR2) {}
    }
    note("cases", "[" + results.join(",") + "]");
    // Can effects be COPIED onto a scripted layer?  Cheap check: read the
    // Stroke effect's animated End keys off the EN outline solid so the
    // rebuild can replay them.
    var fxProbe = "null";
    try {
        for (var q = 1; q <= comp.numLayers; q++) {
            var L2 = comp.layer(q);
            var fx = L2.property("ADBE Effect Parade");
            if (fx && fx.numProperties) {
                var names = [];
                for (var f = 1; f <= fx.numProperties; f++)
                    names.push(jstr(fx.property(f).matchName));
                fxProbe = "{" + '"layer":' + jstr(L2.name.substring(0, 40)) +
                          ',"effects":[' + names.join(",") + "]}";
                break;
            }
        }
    } catch (eFx) {}
    note("firstEffectStack", fxProbe);
} catch (e) {
    note("fatal", jstr(e.toString() + (e.line ? " @" + e.line : "")));
}
try { if (proj) proj.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC) {}
app.endSuppressDialogs(false);
OUT.parent.create();
OUT.open("w");
OUT.write("{" + recs.join(",\n") + "}");
OUT.close();
app.quit();
