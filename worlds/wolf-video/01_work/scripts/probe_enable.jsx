// probe_enable.jsx - everything you must know BEFORE editing an ENABLE layer.
//
// Reads  01_work/enable_probe_job.json
//          {"lang":"ES","targets":[{"comp":"<localized comp name>",
//                                   "layers":["L7","Benefits_EN|L5"],
//                                   "frame":222}, ...]}
// Writes 01_work/enable_probe_out.json
//
// A surgical edit needs answers a rendered frame cannot give:
//   * is position/scale ANIMATED? setting a static value on a keyframed
//     property silently kills a slide-in.
//   * is the layer revealed by a TRACK MATTE? those must not be moved - the
//     reveal is geometry-tuned and the first line vanishes from the render.
//   * how many comps USE this precomp? editing inside a shared precomp changes
//     every comp that uses it, including approved ones.
//   * the text doc's real fontSize / leading / box size, per style RUN - a
//     layer here is routinely several sizes.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var FOLDER = REPO + "/00_source/aep_sources/" +
        "EN_WL_AMF_2026_360 Tree_Enable pillar folder/";
    var jobFile = REPO + "/01_work/enable_probe_job.json";
    var dst = REPO + "/01_work/enable_probe_out.json";
    var out = REPO + "/01_work/enable_probe_out.txt";
    var res = [];
    function log(s) { res.push(s); }
    function J(s) {
        s = String(s === null || s === undefined ? "" : s)
            .replace(/\\/g, "\\\\").replace(/"/g, '\\"')
            .replace(/\r/g, "\\r").replace(/\n/g, "\\n").replace(/\t/g, "\\t");
        var o = "";
        for (var i = 0; i < s.length; i++) {
            var c = s.charCodeAt(i);
            o += (c < 32 || c > 126) ? ("\\u" + ("000" + c.toString(16)).slice(-4)) : s.charAt(i);
        }
        return '"' + o + '"';
    }
    function findComp(name) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === name) return it;
        }
        return null;
    }
    function usedBy(item) {
        // how many comps place this precomp - editing inside it hits them all
        var n = 0;
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (!(it instanceof CompItem)) continue;
            for (var L = 1; L <= it.numLayers; L++) {
                if (it.layer(L).source === item) { n++; break; }
            }
        }
        return n;
    }
    function resolve(comp, key) {
        var host = comp, rest = key, hostLayer = null, bar = key.indexOf("|");
        if (bar >= 0) {
            var pname = key.substring(0, bar);
            rest = key.substring(bar + 1);
            host = null;
            for (var L = 1; L <= comp.numLayers; L++) {
                var s = comp.layer(L).source;
                if (s instanceof CompItem && s.name === pname) {
                    host = s; hostLayer = comp.layer(L); break;
                }
            }
            if (!host) return null;
        }
        var m = rest.match(/^L(\d+)$/);
        if (!m) return null;
        var i = parseInt(m[1], 10);
        if (i < 1 || i > host.numLayers) return null;
        return { layer: host.layer(i), host: host, hostLayer: hostLayer };
    }
    function propInfo(ly, name) {
        try {
            var p = ly.property("ADBE Transform Group").property(name);
            if (!p) return "null";
            var v = p.value;
            var s = (v instanceof Array) ? ("[" + v[0].toFixed(1) + "," + v[1].toFixed(1) + "]")
                                         : String(v);
            var ks = [];
            // p.value is the value at AE's CURRENT time, which this script never
            // sets - so for an ANIMATED property it is meaningless. Dump the
            // keys and let the planner take the worst case.
            for (var kk = 1; kk <= p.numKeys; kk++) {
                var kv = p.keyValue(kk);
                ks.push("[" + p.keyTime(kk).toFixed(3) + "," +
                        ((kv instanceof Array) ? (kv[0].toFixed(2) + "," + kv[1].toFixed(2))
                                               : Number(kv).toFixed(2)) + "]");
            }
            return '{"v":' + J(s) + ',"keys":' + p.numKeys + ',"expr":' +
                   (p.expressionEnabled ? "true" : "false") +
                   ',"k":[' + ks.join(",") + "]}";
        } catch (e) { return "null"; }
    }
    try {
        var f = new File(jobFile); f.encoding = "UTF-8"; f.open("r");
        var job = eval("(" + f.read() + ")"); f.close();
        var LANG = job.lang;
        var want = job.file || (LANG + "_WL_AMF_2026_360 Tree_Enable pillar.aep");
        if (!app.project.file || decodeURI(app.project.file.name) !== want) {
            app.open(new File(FOLDER + want));
        }
        var parts = [];
        for (var ti = 0; ti < job.targets.length; ti++) {
            var T = job.targets[ti];
            var comp = findComp(T.comp);
            if (!comp) { log("MISSING COMP " + T.comp); continue; }
            var tSec = T.frame / comp.frameRate;
            for (var ki = 0; ki < T.layers.length; ki++) {
                var key = T.layers[ki];
                var r = resolve(comp, key);
                if (!r) { log("UNRESOLVED " + T.comp + " " + key); continue; }
                var ly = r.layer;
                var lt = tSec;
                if (r.hostLayer) { lt = tSec - r.hostLayer.startTime; }

                var o = ['"comp":' + J(T.comp), '"key":' + J(key),
                         '"frame":' + T.frame,
                         '"name":' + J(ly.name),
                         '"index":' + ly.index,
                         '"enabled":' + (ly.enabled ? "true" : "false"),
                         '"inPoint":' + ly.inPoint.toFixed(3),
                         '"outPoint":' + ly.outPoint.toFixed(3),
                         '"startTime":' + ly.startTime.toFixed(3),
                         '"parent":' + J(ly.parent ? ly.parent.name : ""),
                         '"matte":' + J(String(ly.trackMatteType)),
                         '"hasMatteAbove":' +
                             ((ly.index > 1 && r.host.layer(ly.index - 1)) ? "true" : "false"),
                         '"position":' + propInfo(ly, "ADBE Position"),
                         '"anchor":' + propInfo(ly, "ADBE Anchor Point"),
                         '"scale":' + propInfo(ly, "ADBE Scale"),
                         '"opacity":' + propInfo(ly, "ADBE Opacity"),
                         '"hostComp":' + J(r.host.name),
                         '"hostUsedBy":' + (r.host === comp ? 1 : usedBy(r.host))];
                try {
                    var td = ly.property("ADBE Text Properties").property("ADBE Text Document");
                    var v = td.value;
                    o.push('"textKeys":' + td.numKeys);
                    o.push('"text":' + J(v.text));
                    o.push('"fontSize":' + v.fontSize);
                    o.push('"font":' + J(v.font));
                    o.push('"leading":' + (v.autoLeading ? "\"auto\"" : v.leading));
                    o.push('"tracking":' + v.tracking);
                    o.push('"justification":' + J(String(v.justification)));
                    o.push('"boxText":' + (v.boxText ? "true" : "false"));
                    if (v.boxText) {
                        o.push('"boxSize":[' + v.boxTextSize[0].toFixed(1) + "," +
                               v.boxTextSize[1].toFixed(1) + "]");
                        o.push('"boxPos":[' + v.boxTextPos[0].toFixed(1) + "," +
                               v.boxTextPos[1].toFixed(1) + "]");
                    }
                    // per-RUN sizes: one layer here is routinely several styles
                    var runs = [];
                    try {
                        var n = v.text.length;
                        var i2 = 0;
                        while (i2 < n) {
                            var st = v.characterRange(i2, i2 + 1);   // characterRange lives on the TextDocument VALUE (24.3+); getStyleAt does not exist in this build
                            var fs = st.fontSize, fnt = st.font, j2 = i2 + 1;
                            while (j2 < n) {
                                var s2 = v.characterRange(j2, j2 + 1);
                                if (s2.fontSize !== fs || s2.font !== fnt) break;
                                j2++;
                            }
                            runs.push("{\"from\":" + i2 + ",\"to\":" + j2 +
                                      ",\"size\":" + fs + ",\"font\":" + J(fnt) + "}");
                            i2 = j2;
                        }
                    } catch (eRun) { runs.push("{\"error\":" + J(eRun.toString()) + "}"); }
                    o.push('"runs":[' + runs.join(",") + "]");
                } catch (eT) { o.push('"text":null'); }
                try {
                    var sr = ly.sourceRectAtTime(lt, false);
                    o.push('"srcRect":[' + sr.left.toFixed(1) + "," + sr.top.toFixed(1) +
                           "," + sr.width.toFixed(1) + "," + sr.height.toFixed(1) + "]");
                } catch (eS) {}
                parts.push("{" + o.join(",") + "}");
            }
        }
        var o2 = new File(dst); o2.encoding = "UTF-8"; o2.open("w");
        o2.write("[" + parts.join(",\n") + "]"); o2.close();
        log("PROBED " + parts.length + " layer(s) -> " + dst);
    } catch (eAll) { log("ERROR " + eAll.toString() + " line " + eAll.line); }
    try {
        var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w");
        fo.write(res.join("\n")); fo.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
