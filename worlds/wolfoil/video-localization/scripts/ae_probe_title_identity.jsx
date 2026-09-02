// ae_probe_title_identity.jsx -- read-only proof of the title-precomp identity
// collision that ae_rebuild_outline_headings.jsx used to have.
//
// For every comp holding outline artwork it prints, side by side:
//   * the parent pool a NAME key produces  (the old behaviour)
//   * the parent pool an ITEM-ID key produces (the fix)
// and, for each pool, the hidden text layers the rebuild's copy search would
// see.  If the two pools differ the comp name is not an identity.
//
// Run: AfterFX.exe -m -noui -r ae_probe_title_identity.jsx
//      AE_PROBE_PROJECT=<.aep>  AE_PROBE_REPORT=<.txt>

var PROJ = $.getenv("AE_PROBE_PROJECT") || "";
var REPORT = new File($.getenv("AE_PROBE_REPORT") ||
                      (new File($.fileName).parent.parent.fsName +
                       "/run-logs/_title_identity_probe.txt"));
var rep = [];
function L(s) { rep.push(String(s)); }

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

app.beginSuppressDialogs();
try {
    var proj = app.open(new File(PROJ));
    L("PROJECT " + PROJ);
    var comps = [];
    for (var i = 1; i <= proj.numItems; i++)
        if (proj.item(i) instanceof CompItem) comps.push(proj.item(i));

    var byName = {}, byId = {};
    for (var c = 0; c < comps.length; c++)
        for (var li = 1; li <= comps[c].numLayers; li++) {
            var src = null;
            try { src = comps[c].layer(li).source; } catch (e) {}
            if (!(src instanceof CompItem)) continue;
            if (!byName[src.name]) byName[src.name] = [];
            byName[src.name].push(comps[c]);
            if (!byId[src.id]) byId[src.id] = [];
            byId[src.id].push(comps[c]);
        }

    for (var t = 0; t < comps.length; t++) {
        var T = comps[t], has = false;
        for (var lj = 1; lj <= T.numLayers; lj++)
            if (T.layer(lj).enabled && isOutlineArt(T.layer(lj))) has = true;
        if (!has) continue;
        var pn = byName[T.name] || [], pi = byId[T.id] || [];
        var nn = [], ni = [];
        for (var a = 0; a < pn.length; a++) nn.push(pn[a].name);
        for (var b = 0; b < pi.length; b++) ni.push(pi[b].name);
        L("OUTLINECOMP|" + T.name + "|id=" + T.id +
          "|byName=" + nn.join("+") + "|byId=" + ni.join("+") +
          "|COLLISION=" + ((nn.length !== ni.length) ? "YES" : "no"));
        // what the copy search would find in each pool
        for (var p = 0; p < pn.length; p++) {
            for (var lk = 1; lk <= pn[p].numLayers; lk++) {
                var cand = pn[p].layer(lk);
                if (!(cand instanceof TextLayer)) continue;
                if (cand.enabled) continue;
                var txt = "";
                try {
                    var pr = cand.property("Source Text");
                    txt = String(((pr.numKeys > 0) ? pr.keyValue(1) : pr.value).text);
                } catch (eX) {}
                if (!txt) continue;
                var inIdPool = false;
                for (var z = 0; z < pi.length; z++) if (pi[z] === pn[p]) inIdPool = true;
                L("    CANDIDATE|" + T.name + "|host=" + pn[p].name +
                  "|inIdPool=" + (inIdPool ? "yes" : "NO") +
                  "|text=" + txt.replace(/[\r\n\x03]/g, " / ").substr(0, 60));
            }
        }
    }
} catch (e) {
    L("FATAL " + e.toString());
}
app.endSuppressDialogs(false);
REPORT.encoding = "UTF-8"; REPORT.open("w");
REPORT.write(rep.join("\n")); REPORT.close();
app.quit();
