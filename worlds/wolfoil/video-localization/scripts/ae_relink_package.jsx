// ae_relink_package.jsx — point a Collect Files package's footage at our copy.
//
// Wolf Oil collect their packages on a machine whose paths we do not have, so
// every footage item is stored as `C:\Users\user243\...\(Footage)\...`.  After
// Effects re-finds most of them relative to the project, but not all: an
// Illustrator file imported as layers becomes one footage item per layer,
// living in a folder AE synthesises (`<name> Layers\<name>.ai`), and those are
// the ones its search misses.  They then look exactly like artwork the client
// never sent -- 28 files, 31 deliverable frames, all sitting on disk.
//
// This walks the package once, indexes it by the path tail below `(Footage)`,
// and repoints every unresolved item at our copy.  Matching on the tail rather
// than the basename matters: `WL_ICON_NAV_TecDoc.ai` exists under three
// different `Layers` folders and they are not interchangeable.
//
// Rule 4 says a scripted replace() does not PERSIST for AI-layer items, so this
// is written to run in-session before a render -- same mechanism as
// scripts/proxies.txt -- and it verifies by re-reading footageMissing rather
// than trusting the call.
//
// ENV
//   AE_PKG_AEP    the .aep to open           (required)
//   AE_PKG_ROOT   package root to index      (default: the .aep's folder)
//   AE_PKG_OUT    JSON report                (default: inventory/_relink.json)
//
// Run: AfterFX.exe -m -noui -r <this file>

var SCRIPT_DIR = new File($.fileName).parent;
var BASE = SCRIPT_DIR.parent;
var AEP = $.getenv("AE_PKG_AEP");
var ROOT = $.getenv("AE_PKG_ROOT");
var OUT = new File($.getenv("AE_PKG_OUT") ||
                   (BASE.fsName + "/inventory/_relink.json"));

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

function norm(p) { return String(p).replace(/\\/g, "/").toLowerCase(); }

// ---------- index the package ------------------------------------------------
var byTail = {};       // "assets/logos/x.ai"  -> fsName
var byName = {};       // "x.ai"               -> fsName (ambiguous ones dropped)
var dupName = {};

function indexDir(folder, depth) {
    if (depth > 14) return;
    var items = folder.getFiles();
    for (var i = 0; i < items.length; i++) {
        var it = items[i];
        if (it instanceof Folder) { indexDir(it, depth + 1); continue; }
        var full = norm(it.fsName);
        var k = full.split("(footage)/");
        if (k.length > 1) byTail[k[k.length - 1]] = it.fsName;
        var nm = decodeURI(it.name).toLowerCase();
        if (byName[nm] !== undefined && byName[nm] !== it.fsName) dupName[nm] = true;
        else byName[nm] = it.fsName;
    }
}

// ---------- repoint ----------------------------------------------------------
var proj = app.open(new File(AEP));
var root = new Folder(ROOT || new File(AEP).parent.fsName);
indexDir(root, 0);

var recs = [], fixed = 0, left = 0;
for (var i = 1; i <= proj.numItems; i++) {
    var it = proj.item(i);
    if (!(it instanceof FootageItem) || !it.footageMissing) continue;

    var wants = "";
    try { if (it.mainSource && it.mainSource.file) wants = it.mainSource.file.fsName; }
    catch (e) { }

    var cand = null, how = "";
    var w = norm(wants), parts = w.split("(footage)/");
    if (parts.length > 1 && byTail[parts[parts.length - 1]]) {
        cand = byTail[parts[parts.length - 1]]; how = "tail";
    } else {
        var nm = w.split("/").pop();
        if (byName[nm] && !dupName[nm]) { cand = byName[nm]; how = "name"; }
    }

    var ok = false;
    if (cand) {
        try { it.replace(new File(cand)); } catch (e2) { }
        ok = !it.footageMissing;          // verify, never trust the call
    }
    if (ok) fixed++; else left++;
    recs.push("{" + '"name":' + jstr(it.name) +
              ',"wants":' + jstr(wants) +
              ',"found":' + jstr(cand || "") +
              ',"how":' + jstr(cand ? how : "none") +
              ',"resolved":' + (ok ? "true" : "false") + "}");
}

OUT.encoding = "UTF-8"; OUT.open("w");
OUT.write('{"aep":' + jstr(AEP) + ',"fixed":' + fixed + ',"left":' + left +
          ',"items":[' + recs.join(",\n") + "]}");
OUT.close();
proj.close(CloseOptions.DO_NOT_SAVE_CHANGES);
