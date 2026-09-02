// ae_probe_masks_step.jsx — same feasibility test, instrumented step by step.
//
// The one-shot version returned exit 1 with no output file, i.e. AE died or
// hung somewhere inside.  A log flushed to disk after EVERY step turns "it
// failed" into "it failed HERE", which is the only useful form of the answer.
// Writes nothing to the project; closes without saving.
//
// Env: AE_PROBE_PROJECT, AE_PROBE_COMP, AE_PROBE_INDEX, AE_PROBE_MODE
//      AE_PROBE_MODE = "menu"   run findMenuCommandId + executeCommand
//                      "dryrun" everything except executeCommand
// Out: inventory/_masks_step.log
// Run: AfterFX.exe -m -noui -r <this file>

var SCRIPT_DIR = new File($.fileName).parent;
var BASE = SCRIPT_DIR.parent;
var PROJ = $.getenv("AE_PROBE_PROJECT");
var WANT = $.getenv("AE_PROBE_COMP");
var IDX = parseInt($.getenv("AE_PROBE_INDEX") || "4", 10);
var MODE = $.getenv("AE_PROBE_MODE") || "menu";
var LOG = new File(BASE.fsName + "/inventory/_masks_step.log");

LOG.parent.create();
LOG.encoding = "UTF-8";
LOG.open("w"); LOG.write("start mode=" + MODE + "\n"); LOG.close();
function step(s) {
    LOG.open("a"); LOG.write(s + "\n"); LOG.close();
}

app.beginSuppressDialogs();
var proj = null;
try {
    proj = app.open(new File(PROJ));
    step("opened project");
    var comp = null;
    for (var i = 1; i <= proj.numItems; i++) {
        var it = proj.item(i);
        if (it instanceof CompItem && it.name === WANT) { comp = it; break; }
    }
    step("comp " + (comp ? ("found, layers=" + comp.numLayers) : "NOT FOUND"));
    if (!comp) throw new Error("no comp");

    var cmdId = -1;
    try { cmdId = app.findMenuCommandId("Create Masks from Text"); }
    catch (eF) { step("findMenuCommandId THREW " + eF.toString()); }
    step("menuCommandId=" + cmdId);

    var src = comp.layer(IDX);
    step("src layer [" + IDX + "] '" + src.name.substring(0, 40) +
         "' isText=" + (src instanceof TextLayer));

    var dup = src.duplicate();
    dup.enabled = true;
    step("duplicated -> layers=" + comp.numLayers);

    // \uXXXX escapes, same convention as the apply file: the shell cannot be
    // trusted to carry Cyrillic through a cp1252 console.
    var TXT = String($.getenv("AE_PROBE_TEXT") || "UITSTEKENDE CORROSIEBESCHERMING")
        .replace(/\\u([0-9a-fA-F]{4})/g,
                 function (m, h) { return String.fromCharCode(parseInt(h, 16)); });
    var FONT = $.getenv("AE_PROBE_FONT") || "";
    var p = dup.property("Source Text"), td = p.value;
    td.text = TXT;
    p.setValue(td);
    if (FONT) {
        var td2 = p.value;
        td2.characterRange(0, TXT.length).font = FONT;
        p.setValue(td2);
        var td3 = p.value;
        step("font asked=" + FONT + " got=" + td3.font +
             " loc=" + String(td3.fontLocation).split(/[\\\/]/).pop());
    }
    step("text set (" + TXT.length + " chars)");

    // A LAYER menu command acts on the active viewer's selection, not on a
    // comp object -- so the comp has to be the active item first.
    try { comp.openInViewer(); } catch (eV) { step("openInViewer THREW " + eV.toString()); }
    try {
        step("activeItem=" + (app.project.activeItem ? app.project.activeItem.name : "null"));
    } catch (eA) {}
    for (var s = 1; s <= comp.numLayers; s++) comp.layer(s).selected = false;
    dup.selected = true;
    step("selected, selection size=" + comp.selectedLayers.length);

    if (MODE === "menu" && cmdId > 0) {
        step("about to executeCommand " + cmdId);
        app.executeCommand(cmdId);
        step("executeCommand RETURNED, layers=" + comp.numLayers);
        for (var n = 1; n <= comp.numLayers; n++) {
            var ly = comp.layer(n);
            var mk = 0;
            try { mk = ly.property("ADBE Mask Parade").numProperties; } catch (eM) {}
            if (mk > 0 && /OUTLINE/i.test(ly.name)) {
                var names = [];
                var mg = ly.property("ADBE Mask Parade");
                for (var m = 1; m <= Math.min(mk, 10); m++)
                    names.push(mg.property(m).name);
                step("OUTLINE LAYER '" + ly.name.substring(0, 50) + "' masks=" + mk +
                     " first=" + names.join(","));
            }
        }
    } else {
        step("dryrun: executeCommand skipped");
    }
} catch (e) {
    step("EXCEPTION " + e.toString() + (e.line ? " @line " + e.line : ""));
}
try { if (proj) proj.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC) {}
app.endSuppressDialogs(false);
step("done");
app.quit();
