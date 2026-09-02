// Inventory all comps + text layers of an AEP into JSON.
// Reads job config from ae_inventory_job.json: {"project": "...", "out": "..."}
(function () {
    var JOB_PATH = "/Users/thomascortebeeck/wolf-oil/01_work/ae_inventory_job.json";

    function readFile(path) {
        var f = new File(path);
        f.encoding = "UTF-8";
        f.open("r");
        var s = f.read();
        f.close();
        return s;
    }

    function jsonEscape(s) {
        if (s === null || s === undefined) return "null";
        s = String(s);
        var out = "";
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

    function J(v) { // tiny JSON stringifier
        if (v === null || v === undefined) return "null";
        if (typeof v === "number") return isFinite(v) ? String(Math.round(v * 1000) / 1000) : "null";
        if (typeof v === "boolean") return String(v);
        if (typeof v === "string") return jsonEscape(v);
        if (v instanceof Array) {
            var parts = [];
            for (var i = 0; i < v.length; i++) parts.push(J(v[i]));
            return "[" + parts.join(",") + "]";
        }
        var kv = [];
        for (var k in v) if (v.hasOwnProperty(k)) kv.push(jsonEscape(k) + ":" + J(v[k]));
        return "{" + kv.join(",") + "}";
    }

    function folderPath(item) {
        var parts = [];
        var f = item.parentFolder;
        while (f && f !== app.project.rootFolder) {
            parts.unshift(f.name);
            f = f.parentFolder;
        }
        return parts.join("/");
    }

    function justName(j) {
        var m = {};
        m[ParagraphJustification.LEFT_JUSTIFY] = "LEFT";
        m[ParagraphJustification.RIGHT_JUSTIFY] = "RIGHT";
        m[ParagraphJustification.CENTER_JUSTIFY] = "CENTER";
        m[ParagraphJustification.FULL_JUSTIFY_LASTLINE_LEFT] = "FULL_LL";
        m[ParagraphJustification.FULL_JUSTIFY_LASTLINE_RIGHT] = "FULL_LR";
        m[ParagraphJustification.FULL_JUSTIFY_LASTLINE_CENTER] = "FULL_LC";
        m[ParagraphJustification.FULL_JUSTIFY_LASTLINE_FULL] = "FULL_FULL";
        return m[j] || ("?" + j);
    }

    var job = eval("(" + readFile(JOB_PATH) + ")");

    app.beginSuppressDialogs();
    try {
        if (app.project && app.project.file && app.project.file.fsName !== job.project) {
            app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES);
        }
        if (!app.project || !app.project.file || app.project.file.fsName !== job.project) {
            app.open(new File(job.project));
        }
    } catch (eOpen) {}

    var proj = app.project;
    var comps = [];
    var fontSet = {};

    for (var i = 1; i <= proj.numItems; i++) {
        var item = proj.item(i);
        if (!(item instanceof CompItem)) continue;
        var comp = {
            name: item.name,
            id: item.id,
            folder: folderPath(item),
            width: item.width,
            height: item.height,
            duration: item.duration,
            frameRate: item.frameRate,
            numLayers: item.numLayers,
            textLayers: []
        };
        for (var li = 1; li <= item.numLayers; li++) {
            var layer = item.layer(li);
            var stProp = null;
            try { stProp = layer.property("Source Text"); } catch (e1) {}
            if (!stProp) continue;
            var td = null;
            try { td = stProp.value; } catch (e2) {}
            if (!td) continue;

            var t = (layer.inPoint + layer.outPoint) / 2;
            if (t < 0) t = 0;
            if (t >= item.duration) t = item.duration - 0.01;

            var rec = {
                index: li,
                name: layer.name,
                inPoint: layer.inPoint,
                outPoint: layer.outPoint,
                enabled: layer.enabled,
                isGuide: layer.guideLayer === true,
                text: null, font: null, fontFamily: null, fontStyle: null,
                isSubstitute: null, fontSize: null, boxText: null,
                boxSize: null, justification: null, leading: null,
                tracking: null, allCaps: null,
                pos: null, anchor: null, scale: null,
                rect: null, parentLayer: null,
                hasSourceExpr: false, numAnimators: 0,
                styleRuns: null
            };
            try { rec.text = td.text; } catch (e3) {}
            try { rec.font = td.font; } catch (e4) {}
            try { rec.fontSize = td.fontSize; } catch (e5) {}
            try { rec.boxText = td.boxText; } catch (e6) {}
            try { if (td.boxText) rec.boxSize = [td.boxTextSize[0], td.boxTextSize[1]]; } catch (e7) {}
            try { rec.justification = justName(td.justification); } catch (e8) {}
            try { rec.leading = td.autoLeading ? "auto" : td.leading; } catch (e9) {}
            try { rec.tracking = td.tracking; } catch (e10) {}
            try {
                var fo = td.fontObject;
                rec.fontFamily = fo.familyName;
                rec.fontStyle = fo.styleName;
                rec.isSubstitute = fo.isSubstitute === true;
            } catch (e11) {}
            try {
                var caps = td.fontCapsOption;
                rec.allCaps = (caps === FontCapsOption.CAPS_OPTION_ALL_CAPS);
            } catch (e12) {}
            try { rec.pos = layer.property("Position").value; } catch (e13) {}
            try { rec.anchor = layer.property("Anchor Point").value; } catch (e14) {}
            try { rec.scale = layer.property("Scale").value; } catch (e15) {}
            try {
                var r = layer.sourceRectAtTime(t, false);
                rec.rect = { top: r.top, left: r.left, width: r.width, height: r.height };
            } catch (e16) {}
            try { rec.parentLayer = layer.parent ? layer.parent.name : null; } catch (e17) {}
            try { rec.hasSourceExpr = stProp.expression !== "" && stProp.expression !== null; } catch (e18) {}
            try {
                rec.numAnimators = layer.property("ADBE Text Properties").property("ADBE Text Animators").numProperties;
            } catch (e19) {}
            // style runs via characterRange (AE 24.3+)
            try {
                var runs = [];
                var n = td.text.length;
                var cur = null;
                for (var ci = 0; ci < n; ci++) {
                    var cr = td.characterRange(ci, ci + 1);
                    var key = cr.fontObject.postScriptName + "|" + cr.fontSize;
                    if (cur && cur.key === key) { cur.end = ci + 1; }
                    else {
                        if (cur) runs.push(cur);
                        cur = { key: key, start: ci, end: ci + 1, font: cr.fontObject.postScriptName, size: cr.fontSize };
                    }
                }
                if (cur) runs.push(cur);
                var slim = [];
                for (var ri = 0; ri < runs.length; ri++) {
                    slim.push({ s: runs[ri].start, e: runs[ri].end, font: runs[ri].font, size: runs[ri].size });
                }
                rec.styleRuns = slim;
            } catch (e20) { rec.styleRuns = null; }

            if (rec.font) fontSet[rec.font + " | " + rec.fontFamily + " " + rec.fontStyle + (rec.isSubstitute ? " (SUBSTITUTE)" : "")] = true;
            comp.textLayers.push(rec);
        }
        comps.push(comp);
    }
    app.endSuppressDialogs(false);

    var fonts = [];
    for (var fk in fontSet) if (fontSet.hasOwnProperty(fk)) fonts.push(fk);

    var result = {
        aeVersion: app.version,
        project: proj.file ? proj.file.fsName : null,
        numItems: proj.numItems,
        fonts: fonts,
        comps: comps
    };

    var out = new File(job.out);
    out.encoding = "UTF-8";
    out.open("w");
    out.write(J(result));
    out.close();
})();
