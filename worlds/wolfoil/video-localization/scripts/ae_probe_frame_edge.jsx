// ae_probe_frame_edge.jsx — why did the frame-edge guard not fire?
//
// R4a widens a title box to keep it on one line.  ae_apply_workbook.jsx:497
// then pulls the box back until the rendered right edge sits inside the comp,
// and for FR and ES on five comps it plainly did not.  Three explanations look
// identical from the outside, and each needs a different fix:
//
//   1. WRONG FRAME.  The guard measures `ly.containingComp`.  If the layer
//      lives in a precomp wider than the comp being rendered, cc.width is not
//      the picture the viewer sees, and the check passes while the text is off
//      the actual frame.
//   2. WRONG MOMENT.  The guard measures at ONE time, the midpoint of the
//      layer's visible span.  This text flies in from x=-1347.  If it is still
//      travelling at that instant its right edge is small, the check passes
//      trivially, and the text overflows only once it settles.
//   3. RAN OUT.  The pull-back loop is capped at 6 steps of x0.92, a floor of
//      60.6% of the widened box.  If that is not enough it exits silently.
//
// So: report the containing comp AND the render comp, and sample the right
// edge across the whole visible span rather than at one point.  Whichever of
// the three it is will be obvious in the numbers.
//
// Env: AE_PROBE_PROJECT  path to a .aep  (required)
//      AE_PROBE_COMP     comp name       (required)
//      AE_PROBE_SAMPLES  default 12
// Output: inventory/_frame_edge_probe.json
// Run: AfterFX.exe -m -noui -r <this file>

var SCRIPT_DIR = new File($.fileName).parent;
var BASE = SCRIPT_DIR.parent;
var OUT = new File(BASE.fsName + "/inventory/_frame_edge_probe.json");
var PROJ = $.getenv("AE_PROBE_PROJECT");
var WANT = $.getenv("AE_PROBE_COMP");
var NS = parseInt($.getenv("AE_PROBE_SAMPLES") || "12", 10);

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
    return (n === null || isNaN(n)) ? "null" : String(Math.round(n * 100) / 100);
}

function findComp(proj, name) {
    for (var i = 1; i <= proj.numItems; i++) {
        var it = proj.item(i);
        if (it instanceof CompItem && it.name === name) return it;
    }
    return null;
}

function animatorCount(ly) {
    try {
        return ly.property("ADBE Text Properties")
                 .property("ADBE Text Animators").numProperties;
    } catch (e) { return -1; }
}

var recs = [];
app.open(new File(PROJ));
var comp = findComp(app.project, WANT);
if (!comp) {
    recs.push('{"error":' + jstr("comp not found: " + WANT) + "}");
} else {
    for (var i = 1; i <= comp.numLayers; i++) {
        var ly = comp.layer(i);
        if (!(ly instanceof TextLayer)) continue;

        var cc = null, ccName = "", ccW = null, ccH = null;
        try {
            cc = ly.containingComp;
            ccName = cc.name; ccW = cc.width; ccH = cc.height;
        } catch (eC) {}

        var boxW = null;
        try {
            var td = ly.property("Source Text").value;
            if (td.boxText) boxW = td.boxTextSize[0];
        } catch (eB) {}

        // the span the guard samples inside, and the one point it picks
        var a = Math.max(ly.inPoint, 0), b = Math.min(ly.outPoint, comp.duration);
        var mid = (b > a) ? a + (b - a) * 0.5 : a;

        var samples = [], worstEdge = -1e9, worstT = null;
        for (var s = 0; s < NS; s++) {
            var t = (b > a) ? a + (b - a) * (s + 0.5) / NS : a;
            var edge = null, rw = null;
            try {
                if (cc) cc.time = t;
                var rr = ly.sourceRectAtTime(t, false);
                rw = rr.width;
                edge = ly.sourcePointToComp([rr.left + rr.width, rr.top])[0];
                if (edge > worstEdge) { worstEdge = edge; worstT = t; }
            } catch (eS) {}
            samples.push("{" +
                '"t":' + jnum(t) +
                ',"rectW":' + jnum(rw) +
                ',"rightEdgeInComp":' + jnum(edge) + "}");
        }

        // what the guard itself would have seen, at its single sample time
        var guardEdge = null;
        try {
            if (cc) cc.time = mid;
            var rm = ly.sourceRectAtTime(mid, false);
            guardEdge = ly.sourcePointToComp([rm.left + rm.width, rm.top])[0];
        } catch (eG) {}

        recs.push("{" +
            '"layer":' + jstr(ly.name) +
            ',"index":' + i +
            ',"renderComp":' + jstr(comp.name) +
            ',"renderCompW":' + jnum(comp.width) +
            ',"containingComp":' + jstr(ccName) +
            ',"containingCompW":' + jnum(ccW) +
            ',"containingCompH":' + jnum(ccH) +
            // hypothesis 1 is true when these two widths differ
            ',"sameFrame":' + ((ccW === comp.width) ? "true" : "false") +
            ',"boxTextW":' + jnum(boxW) +
            ',"animators":' + animatorCount(ly) +
            ',"guardSampleT":' + jnum(mid) +
            ',"guardSawRightEdge":' + jnum(guardEdge) +
            // hypothesis 2 is true when the guard's edge is comfortably inside
            // but some other moment is not
            ',"worstRightEdge":' + jnum(worstEdge) +
            ',"worstAtT":' + jnum(worstT) +
            ',"limit":' + jnum(comp.width - 8) +
            ',"overflowsAtWorst":' +
                ((worstEdge > comp.width - 8) ? "true" : "false") +
            ',"guardWouldHaveFired":' +
                ((guardEdge !== null && guardEdge > comp.width - 8)
                 ? "true" : "false") +
            ',"samples":[' + samples.join(",") + "]}");
    }
}

OUT.parent.create();
OUT.open("w");
OUT.write("[" + recs.join(",\n") + "]");
OUT.close();
app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES);
