// ae_verify_inventory.jsx — independent re-read of selected comps.
//
// Confirms ae_inventory.jsx by taking a DIFFERENT route to the same facts:
// the whole-document TextDocument API (td.text / td.font / td.fontSize)
// instead of the per-character characterRange() scan the inventory uses.  If
// the run-scanner mis-attributed a font or dropped characters, the two
// readings disagree.
//
// Reads verify_config.txt: one "slug|comp name" per line, plus a line
// "project:<slug>|<path>" for each project.  Writes inventory/_verify.json.

var SCRIPT_DIR = new File($.fileName).parent;
var BASE = SCRIPT_DIR.parent;
var CFG = new File($.getenv("AE_VERIFY_CONFIG") ||
                   (SCRIPT_DIR.fsName + "/ae_verify_config.txt"));
var OUT = new File(BASE.fsName + "/inventory/_verify.json");

function jstr(s) {
    if (s === null || s === undefined) return "null";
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
    return String(Math.round(n * 1000) / 1000);
}

CFG.open("r"); var raw = CFG.read(); CFG.close();
var lines = raw.split(/\r\n|\r|\n/);
var projects = {}, wanted = [];
for (var i = 0; i < lines.length; i++) {
    var s = lines[i].replace(/^\s+|\s+$/g, "");
    if (!s || s.charAt(0) === "#") continue;
    var bar = s.indexOf("|");
    if (bar < 0) continue;
    var a = s.substring(0, bar), b = s.substring(bar + 1);
    if (a.indexOf("project:") === 0) projects[a.substring(8)] = b;
    else wanted.push({ slug: a, comp: b });
}

app.beginSuppressDialogs();
var recs = [];
for (var w = 0; w < wanted.length; w++) {
    var slug = wanted[w].slug, cname = wanted[w].comp;
    var path = projects[slug];
    if (!path) continue;
    try {
        var proj = app.open(new File(path));
        for (var it = 1; it <= proj.numItems; it++) {
            var comp = proj.item(it);
            if (!(comp instanceof CompItem)) continue;
            if (comp.name !== cname) continue;
            collect(comp, slug, cname, "", 0);
        }
        proj.close(CloseOptions.DO_NOT_SAVE_CHANGES);
    } catch (e) {
        recs.push('{"slug":' + jstr(slug) + ',"comp":' + jstr(cname) +
                  ',"error":' + jstr(e.toString()) + "}");
    }
}
function collect(comp, slug, root, path, depth) {
    if (depth > 12) return;
    for (var L = 1; L <= comp.numLayers; L++) {
        var ly = comp.layer(L);
        if (ly instanceof TextLayer) {
            var td = ly.property("Source Text").value;
            recs.push("{" +
                '"slug":' + jstr(slug) + ',"root":' + jstr(root) +
                ',"comp":' + jstr(comp.name) + ',"index":' + jnum(L) +
                ',"name":' + jstr(ly.name) + ',"text":' + jstr(String(td.text)) +
                ',"doc_font":' + jstr((function () { try { return td.font; } catch (e) { return null; } })()) +
                ',"doc_size":' + jnum((function () { try { return td.fontSize; } catch (e) { return null; } })()) +
                ',"box":' + (function () { try { return td.boxText ? "true" : "false"; } catch (e) { return "false"; } })() +
                ',"box_w":' + jnum((function () { try { return td.boxText ? td.boxTextSize[0] : null; } catch (e) { return null; } })()) +
                "}");
            continue;
        }
        var src = null; try { src = ly.source; } catch (e) {}
        if (src && src instanceof CompItem)
            collect(src, slug, root, path + "/" + ly.name, depth + 1);
    }
}
app.endSuppressDialogs(false);
OUT.encoding = "UTF-8"; OUT.open("w");
OUT.write("[" + recs.join(",\n") + "]"); OUT.close();
app.quit();
