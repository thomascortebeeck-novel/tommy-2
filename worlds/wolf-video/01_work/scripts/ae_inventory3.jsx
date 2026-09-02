// Inventory v3: v2 + sourceText KEYFRAMES, fontCapsOption, precomp source IDs.
// Job config ae_inventory3_job.json: {"jobs": [{"project": "...", "out": "..."}]}
(function () {
    var WORK_DIR = File($.fileName).parent.parent.fsName;  // .../01_work
    var JOB_PATH = WORK_DIR + "/ae_inventory3_job.json";

    function readFile(path) {
        var f = new File(path); f.encoding = "UTF-8"; f.open("r");
        var s = f.read(); f.close(); return s;
    }
    function jsonEscape(s) {
        if (s === null || s === undefined) return "null";
        s = String(s); var out = "";
        for (var i = 0; i < s.length; i++) {
            var c = s.charAt(i), code = s.charCodeAt(i);
            if (c === '"') out += '\\"';
            else if (c === "\\") out += "\\\\";
            else if (c === "\n") out += "\\n";
            else if (c === "\r") out += "\\r";
            else if (c === "\t") out += "\\t";
            else if (code < 32) out += "\\u" + ("0000" + code.toString(16)).slice(-4);
            else out += c;
        }
        return '"' + out + '"';
    }
    function J(v) {
        if (v === null || v === undefined) return "null";
        if (typeof v === "number") return isFinite(v) ? String(Math.round(v * 1000) / 1000) : "null";
        if (typeof v === "boolean") return String(v);
        if (typeof v === "string") return jsonEscape(v);
        if (v instanceof Array) {
            var p = []; for (var i = 0; i < v.length; i++) p.push(J(v[i]));
            return "[" + p.join(",") + "]";
        }
        var kv = [];
        for (var k in v) if (v.hasOwnProperty(k)) kv.push(jsonEscape(k) + ":" + J(v[k]));
        return "{" + kv.join(",") + "}";
    }
    function folderPath(item) {
        var parts = [], f = item.parentFolder;
        while (f && f !== app.project.rootFolder) { parts.unshift(f.name); f = f.parentFolder; }
        return parts.join("/");
    }
    function justName(j) {
        var m = {};
        m[ParagraphJustification.LEFT_JUSTIFY] = "LEFT";
        m[ParagraphJustification.RIGHT_JUSTIFY] = "RIGHT";
        m[ParagraphJustification.CENTER_JUSTIFY] = "CENTER";
        return m[j] || ("?" + j);
    }
    function runsOf(td) {
        try {
            var runs = [], n = td.text.length, cur = null;
            for (var ci = 0; ci < n; ci++) {
                var cr = td.characterRange(ci, ci + 1);
                var lead = null, col = null;
                try { lead = cr.autoLeading ? "auto" : cr.leading; } catch (eL) {}
                try { col = cr.fillColor; } catch (eC) {}
                var colKey = col ? (Math.round(col[0] * 255) + "," + Math.round(col[1] * 255) + "," + Math.round(col[2] * 255)) : "?";
                var key = cr.fontObject.postScriptName + "|" + cr.fontSize + "|" + lead + "|" + colKey;
                if (cur && cur.key === key) { cur.e = ci + 1; }
                else {
                    if (cur) runs.push(cur);
                    cur = { key: key, s: ci, e: ci + 1, font: cr.fontObject.postScriptName,
                            size: cr.fontSize, leading: lead, color: col };
                }
            }
            if (cur) runs.push(cur);
            for (var ri = 0; ri < runs.length; ri++) delete runs[ri].key;
            return runs;
        } catch (e) { return null; }
    }

    function textLayerDetail(layer, comp) {
        var stProp = layer.property("Source Text");
        var td = stProp.value;
        var t = Math.max(layer.inPoint, Math.min(layer.outPoint, comp.duration) - 0.3);
        if (t < 0) t = 0;
        if (t >= comp.duration) t = Math.max(0, comp.duration - 0.01);
        var rec = { text: null, font: null, fontFamily: null, fontStyle: null, isSubstitute: null,
                    fontSize: null, boxText: null, boxSize: null, justification: null,
                    leading: null, tracking: null, pos: null, anchor: null, scale: null,
                    rectLate: null, hasSourceExpr: false, numAnimators: 0, styleRuns: null,
                    fillColor: null, allCaps: null, numKeys: 0, textKeys: null };
        try { rec.text = td.text; } catch (e) {}
        try { rec.font = td.font; } catch (e) {}
        try { rec.fontSize = td.fontSize; } catch (e) {}
        try { rec.boxText = td.boxText; } catch (e) {}
        try { if (td.boxText) rec.boxSize = [td.boxTextSize[0], td.boxTextSize[1]]; } catch (e) {}
        try { rec.justification = justName(td.justification); } catch (e) {}
        try { rec.leading = td.autoLeading ? "auto" : td.leading; } catch (e) {}
        try { rec.tracking = td.tracking; } catch (e) {}
        try { var fo = td.fontObject; rec.fontFamily = fo.familyName; rec.fontStyle = fo.styleName; rec.isSubstitute = fo.isSubstitute === true; } catch (e) {}
        try { rec.fillColor = td.fillColor; } catch (e) {}
        try { rec.allCaps = (td.fontCapsOption === FontCapsOption.CAPS_OPTION_ALL_CAPS); } catch (e) {}
        try { rec.pos = layer.property("Position").value; } catch (e) {}
        try { rec.anchor = layer.property("Anchor Point").value; } catch (e) {}
        try { rec.scale = layer.property("Scale").value; } catch (e) {}
        try {
            var r = layer.sourceRectAtTime(t, false);
            rec.rectLate = { t: t, top: r.top, left: r.left, width: r.width, height: r.height };
        } catch (e) {}
        try { rec.hasSourceExpr = stProp.expression !== "" && stProp.expression !== null; } catch (e) {}
        try { rec.numAnimators = layer.property("ADBE Text Properties").property("ADBE Text Animators").numProperties; } catch (e) {}
        rec.styleRuns = runsOf(td);
        try {
            rec.numKeys = stProp.numKeys;
            if (stProp.numKeys > 0) {
                var keys = [];
                for (var ki = 1; ki <= stProp.numKeys; ki++) {
                    var kt = stProp.keyTime(ki);
                    var kv = stProp.keyValue(ki);
                    var krec = { i: ki, time: kt, text: null, font: null, fontSize: null, styleRuns: null };
                    try { krec.text = kv.text; } catch (e) {}
                    try { krec.font = kv.font; } catch (e) {}
                    try { krec.fontSize = kv.fontSize; } catch (e) {}
                    krec.styleRuns = runsOf(kv);
                    keys.push(krec);
                }
                rec.textKeys = keys;
            }
        } catch (e) {}
        return rec;
    }

    function dumpProject(projPath, outPath) {
        app.beginSuppressDialogs();
        try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (e) {}
        app.open(new File(projPath));

        var proj = app.project;
        var comps = [];
        for (var i = 1; i <= proj.numItems; i++) {
            var item = proj.item(i);
            if (!(item instanceof CompItem)) continue;
            var comp = { name: item.name, id: item.id, folder: folderPath(item),
                         width: item.width, height: item.height, duration: item.duration,
                         frameRate: item.frameRate, layers: [] };
            for (var li = 1; li <= item.numLayers; li++) {
                var layer = item.layer(li);
                var lrec = { index: li, name: layer.name, enabled: layer.enabled,
                             inPoint: layer.inPoint, outPoint: layer.outPoint,
                             type: "other", sourceComp: null, sourceCompId: null, sourceFootage: null,
                             parentLayer: layer.parent ? layer.parent.name : null,
                             isGuide: layer.guideLayer === true, text: null };
                var isText = false;
                try { isText = layer.property("Source Text") !== null && layer instanceof TextLayer; } catch (e) {}
                if (isText) {
                    lrec.type = "text";
                    try { lrec.text = textLayerDetail(layer, item); } catch (eT) { lrec.text = null; }
                } else if (layer instanceof AVLayer && layer.source) {
                    if (layer.source instanceof CompItem) {
                        lrec.type = "precomp";
                        lrec.sourceComp = layer.source.name;
                        lrec.sourceCompId = layer.source.id;
                    } else {
                        lrec.type = "footage";
                        try { lrec.sourceFootage = layer.source.name; } catch (e) {}
                    }
                } else if (layer instanceof ShapeLayer) lrec.type = "shape";
                else if (layer instanceof CameraLayer) lrec.type = "camera";
                else if (layer instanceof LightLayer) lrec.type = "light";
                comp.layers.push(lrec);
            }
            comps.push(comp);
        }

        var rq = [];
        try {
            for (var qi = 1; qi <= proj.renderQueue.numItems; qi++) {
                var it = proj.renderQueue.item(qi);
                var omName = null, omFile = null;
                try { var om = it.outputModule(1); omName = om.name; omFile = om.file ? om.file.fsName : null; } catch (e) {}
                rq.push({ comp: it.comp ? it.comp.name : null, status: String(it.status),
                          outputModule: omName, file: omFile });
            }
        } catch (e) {}

        var result = { aeVersion: app.version, project: projPath, comps: comps, renderQueue: rq };
        var out = new File(outPath);
        out.encoding = "UTF-8"; out.open("w"); out.write(J(result)); out.close();
        app.endSuppressDialogs(false);
    }

    var job = eval("(" + readFile(JOB_PATH) + ")");
    for (var ji = 0; ji < job.jobs.length; ji++) {
        dumpProject(job.jobs[ji].project, job.jobs[ji].out);
    }
    var done = new File(WORK_DIR + "/ae_inventory3_done.txt");
    done.open("w"); done.write("done"); done.close();
})();
