// ae_qc_zones.jsx — derive QC regions from the text layers themselves.
//
// The pilots' QC used rectangles measured by hand, which does not scale to
// 3,000 videos.  Here each text layer reports where it actually is: the four
// corners of its rendered rect are converted to composition space with
// AVLayer.toComp(), chained outward through any precomps it sits inside, and
// sampled across its whole visible life so a moving layer contributes the
// area it sweeps rather than one frozen position.
//
// Output: qc_zones/<comp>.json, consumed by qc_generic.py.
//
// Time inside a precomp can be offset or stretched relative to the parent.
// Zones are unioned over many samples and padded, so that shifts the boundary
// slightly but never loses the region -- acceptable for a containment test,
// and noted here so it is not mistaken for exactness.
//
// Config lines: "<comp name>" per line, plus "project|<path>".
// Run: AfterFX.exe -m -noui -r ae_qc_zones.jsx   with AE_QC_CONFIG set.

var SCRIPT_DIR = new File($.fileName).parent;
var BASE = SCRIPT_DIR.parent;
var CFG = new File($.getenv("AE_QC_CONFIG") ||
                   (SCRIPT_DIR.fsName + "/ae_qc_zones_config.txt"));
// AE_QC_OUTDIR lets one comp's zones be derived once per LANGUAGE into
// separate trees, to be unioned afterwards.  Zones taken from the English
// project alone describe where the ENGLISH text sits, and German or Russian
// copy that wraps to an extra row lands outside them -- which the gate reads
// as artwork damage.  Measured: growing every zone by 120 px turns
// EN_CH_E-PULSE LC COOLANT_0 DE from NEEDS-REVIEW into PASS, about one and a
// half text rows.  Guessing a margin is the wrong fix; measuring each
// language's real bounds and unioning them is the right one.
var OUTDIR = new Folder($.getenv("AE_QC_OUTDIR") || (BASE.fsName + "/qc_zones"));
var SAMPLES = 14;          // positions across each layer's active range
var PAD = 14;              // px of slack for glow, antialiasing and time skew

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
function jnum(n) {
    if (n === null || n === undefined) return "null";
    n = Number(n); if (isNaN(n) || !isFinite(n)) return "null";
    return String(Math.round(n * 100) / 100);
}

var log = [];
var nText = 0, lastErr = "";
if (!OUTDIR.exists) OUTDIR.create();
CFG.open("r"); var raw = CFG.read(); CFG.close();
var lines = raw.split(/\r\n|\r|\n/);
// One SECTION per project| line, each with its own comp list.  The first
// version of this parser kept a single flat list and let every project|
// line overwrite the path, so only the LAST project was ever opened and
// every other section's comps logged as MISS (12 Aug: all 32 Champion
// comps "missing" while their aeps were never opened at all).
var sections = [], sec = null;
for (var i = 0; i < lines.length; i++) {
    var s = lines[i].replace(/^\s+|\s+$/g, "");
    if (!s || s.charAt(0) === "#") continue;
    if (s.indexOf("project|") === 0) {
        sec = { path: s.substring(8), comps: [] };
        sections.push(sec);
    } else if (sec) sec.comps.push(s);
}

app.beginSuppressDialogs();
for (var sc = 0; sc < sections.length; sc++) {
  var wanted = sections[sc].comps;
  log.push("PROJECT " + sections[sc].path);
  try {
    var proj = app.open(new File(sections[sc].path));
    for (var w = 0; w < wanted.length; w++) {
        var comp = null;
        for (var it = 1; it <= proj.numItems; it++) {
            var c = proj.item(it);
            if (c instanceof CompItem && c.name === wanted[w]) { comp = c; break; }
        }
        if (!comp) { log.push("MISS comp " + wanted[w]); continue; }
        var zones = [];
        nText = 0;
        collect(comp, [], zones, 0);
        log.push("  text layers seen: " + nText);
        var out = [];
        for (var z = 0; z < zones.length; z++) {
            var Z = zones[z];
            out.push("{" + '"name":' + jstr(Z.name) + ',"path":' + jstr(Z.path) +
                     ',"x0":' + jnum(Z.x0) + ',"y0":' + jnum(Z.y0) +
                     ',"x1":' + jnum(Z.x1) + ',"y1":' + jnum(Z.y1) +
                     ',"in":' + jnum(Z.tin) + ',"out":' + jnum(Z.tout) + "}");
        }
        var doc = "{" + '"comp":' + jstr(comp.name) +
            ',"width":' + jnum(comp.width) + ',"height":' + jnum(comp.height) +
            ',"fps":' + jnum(comp.frameRate) + ',"duration":' + jnum(comp.duration) +
            ',"pad":' + jnum(PAD) + ',"zones":[' + out.join(",") + "]}";
        var f = new File(OUTDIR.fsName + "/" + comp.name.replace(/[\\\/:*?"<>|]/g, "_") + ".json");
        f.encoding = "UTF-8"; f.open("w"); f.write(doc); f.close();
        log.push(comp.name + ": " + zones.length + " zones");
    }
    proj.close(CloseOptions.DO_NOT_SAVE_CHANGES);
  } catch (e) { log.push("FATAL " + e.toString() + (e.line ? " @" + e.line : "")); }
}
app.endSuppressDialogs(false);

function collect(comp, chain, zones, depth) {
    if (depth > 12) return;
    for (var L = 1; L <= comp.numLayers; L++) {
        var ly = comp.layer(L);
        if (ly instanceof TextLayer) {
            nText++;
            var z = zoneOf(ly, chain);
            if (z) {
                z.name = ly.name;
                z.path = pathOf(chain);
                zones.push(z);
            } else log.push("    no zone for '" + ly.name + "' " + lastErr);
            continue;
        }
        var src = null; try { src = ly.source; } catch (e) {}
        if (src && src instanceof CompItem) {
            chain.push(ly);
            collect(src, chain, zones, depth + 1);
            chain.pop();
        }
    }
}
function pathOf(chain) {
    var p = [];
    for (var i = 0; i < chain.length; i++) p.push(chain[i].name);
    return p.join(" > ");
}
function zoneOf(ly, chain) {
    var a, b;
    try {
        a = Math.max(ly.inPoint, 0);
        b = ly.outPoint;
    } catch (e) { return null; }
    if (!(b > a)) b = a;
    var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, any = false;
    for (var s = 0; s <= SAMPLES; s++) {
        var t = (b > a) ? a + (b - a) * (s / SAMPLES) : a;
        var r;
        try { r = ly.sourceRectAtTime(t, false); }
        catch (e1) { lastErr = "rect:" + e1.toString(); continue; }
        if (!r || r.width <= 0 || r.height <= 0) { lastErr = "empty rect"; continue; }
        var corners = [[r.left, r.top], [r.left + r.width, r.top],
                       [r.left, r.top + r.height], [r.left + r.width, r.top + r.height]];
        for (var k = 0; k < 4; k++) {
            var pt = corners[k];
            // sourcePointToComp() converts from the layer's SOURCE space --
            // which is the space sourceRectAtTime() reports in -- and reads
            // the time from the composition, so each comp's time is set
            // first.  Walking outward, each precomp layer's source space is
            // the comp space the previous step produced.
            try {
                ly.containingComp.time = t;
                pt = ly.sourcePointToComp(pt);
                for (var ci = chain.length - 1; ci >= 0; ci--) {
                    chain[ci].containingComp.time = t;
                    pt = chain[ci].sourcePointToComp(pt);
                }
            } catch (e2) { lastErr = "toComp:" + e2.toString(); continue; }
            if (pt[0] < x0) x0 = pt[0];
            if (pt[0] > x1) x1 = pt[0];
            if (pt[1] < y0) y0 = pt[1];
            if (pt[1] > y1) y1 = pt[1];
            any = true;
        }
    }
    if (!any) return null;
    return { x0: x0 - PAD, y0: y0 - PAD, x1: x1 + PAD, y1: y1 + PAD,
             tin: a, tout: b };
}

var lf = new File(OUTDIR.fsName + "/_zones_log.txt");
lf.encoding = "UTF-8"; lf.open("w"); lf.write(log.join("\n")); lf.close();
app.quit();
