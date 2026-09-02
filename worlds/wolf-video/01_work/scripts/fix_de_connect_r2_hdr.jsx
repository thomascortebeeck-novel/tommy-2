// fix_de_connect_r2_hdr.jsx - DE CONNECT round 2, the top-left header cluster.
// Covers 25 of DE's 48 comments across 24 comps with 8 precomp edits.
//
// What the probe found: every DE header is a SINGLE run of Titillium-Light 70
// with the service name unsplit ("Vernetzen / API-Integration"), while ES - and
// every other language - carries TWO runs, Light 70 for the pillar word and
// Semibold 90 for the service name, split over two lines
// ("Conectar / Integración / API"). So DE never received the header payload the
// other languages got. That single defect is what all 25 comments describe:
// "needs to be in bold", "text needs to be bigger", "split in 2 lines".
//
// The target wording is NOT invented here - it is the `seg` payload already in
// overrides.json, which check_totem_headers.py --connect DE already reports as
// matching the totem menu ('Vernetzen\nAPI-\nIntegration' etc). Applying it is
// therefore the change that makes the render agree with the naming authority.
//
// SCOPE: TecDoc is deliberately excluded. No comment asks for it, and DE's only
// APPROVED files are TecDoc_2/5/6 - which use HEADER_TecDoc_*, a precomp these
// four tools do not share. Confirmed in the usage map before writing this.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var out = REPO + "/01_work/fix_de_connect_r2_hdr_out.txt";
    var res = [];
    function log(s) { res.push(s); }

    // precomp -> service name, exactly as authored in overrides.json (\r = line break)
    var JOBS = [
        { pc: "HEADER_API Feed_Light_EN",        svc: "API-\rIntegration" },
        { pc: "HEADER_API Feed_Dark_EN",         svc: "API-\rIntegration" },
        { pc: "HEADER_Market analyzer_Light_EN", svc: "Markt-\ranalyse" },
        { pc: "HEADER_Market analyzer_Dark_EN",  svc: "Markt-\ranalyse" },
        { pc: "HEADER_Range analyzer_Light_EN",  svc: "Sortiments-\ranalysator" },
        { pc: "HEADER_Range analyzer_Dark_EN",   svc: "Sortiments-\ranalysator" },
        { pc: "HEADER_Reco Tool_Light_EN",       svc: "Empfehlungs-\rtool" },
        { pc: "HEADER_Reco Tool_Dark_EN",        svc: "Empfehlungs-\rtool" }
    ];
    var PILLAR = "Vernetzen\r";
    var A_SIZE = 70, A_FONT = "Titillium-Light";      // style A, from the ES header
    var B_SIZE = 90, B_FONT = "Titillium-Semibold";   // style B

    function findComp(n) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === n) return it;
        }
        return null;
    }
    function rectIn(ly, comp, t) {
        comp.time = t;
        var rr = ly.sourceRectAtTime(t, false);
        var p1 = ly.sourcePointToComp([rr.left, rr.top]);
        var p2 = ly.sourcePointToComp([rr.left + rr.width, rr.top + rr.height]);
        return { l: Math.min(p1[0], p2[0]), r: Math.max(p1[0], p2[0]),
                 t: Math.min(p1[1], p2[1]), b: Math.max(p1[1], p2[1]),
                 cy: (Math.min(p1[1], p2[1]) + Math.max(p1[1], p2[1])) / 2 };
    }
    function shiftY(ly, comp, t, dy) {
        var pos = ly.property("ADBE Transform Group").property("ADBE Position");
        var before = rectIn(ly, comp, t).cy, probe = 100;
        function bump(d) {
            var v = pos.value;
            pos.setValue([v[0], v[1] + d, v[2] === undefined ? 0 : v[2]]);
        }
        bump(probe);
        var perUnit = (rectIn(ly, comp, t).cy - before) / probe;
        if (Math.abs(perUnit) < 1e-6) { bump(-probe); return "CALIB-FAIL"; }
        bump(dy / perUnit - probe);
        return "perUnit=" + perUnit.toFixed(3);
    }

    var touched = [];
    try {
        var want = "DE_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) {
            try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC) {}
            app.open(new File(REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/" + want));
        }
        log("project=" + decodeURI(app.project.file.name));

        for (var j = 0; j < JOBS.length; j++) {
            var job = JOBS[j], pc = findComp(job.pc);
            log("\n== " + job.pc + " ==");
            if (!pc) { log("   PRECOMP NOT FOUND"); continue; }
            var t = pc.duration * 0.5;

            // the text layer is the only one carrying a TextDocument
            var tl = null, tdp = null, icon = null;
            for (var k = 1; k <= pc.numLayers; k++) {
                var L = pc.layer(k);
                try {
                    var p = L.property("ADBE Text Properties").property("ADBE Text Document");
                    if (p && tl === null) { tl = L; tdp = p; }
                } catch (e) {}
                if (/Circle/i.test(L.name)) icon = L;
            }
            if (!tl) { log("   NO TEXT LAYER"); continue; }

            var r0 = rectIn(tl, pc, t);
            log("   before text=\"" + tdp.value.text.replace(/\r/g, " / ") + "\"" +
                "  cy=" + r0.cy.toFixed(1) + " w=" + (r0.r - r0.l).toFixed(1));

            var v = tdp.value;
            v.text = PILLAR + job.svc;
            tdp.setValue(v);

            // setting .text collapses styling onto the first character's style,
            // so both runs must be re-applied afterwards, in order.
            var full = tdp.value;
            var cut = PILLAR.length;
            var ra = full.characterRange(0, cut);
            ra.fontSize = A_SIZE; ra.font = A_FONT;
            var rb = full.characterRange(cut, full.text.length);
            rb.fontSize = B_SIZE; rb.font = B_FONT;

            var r1 = rectIn(tl, pc, t);
            var iconCy = icon ? rectIn(icon, pc, t).cy : null;
            log("   after  text=\"" + tdp.value.text.replace(/\r/g, " / ") + "\"" +
                "  cy=" + r1.cy.toFixed(1) + " w=" + (r1.r - r1.l).toFixed(1) +
                "  iconCy=" + (iconCy === null ? "?" : iconCy.toFixed(1)));

            if (iconCy !== null) {
                var st = shiftY(tl, pc, t, iconCy - r1.cy);
                var r2 = rectIn(tl, pc, t);
                log("   centred on icon (" + st + "): cy=" + r2.cy.toFixed(1) +
                    " top=" + r2.t.toFixed(1) + " bot=" + r2.b.toFixed(1) +
                    " right=" + r2.r.toFixed(1));
            }
            touched.push(job.pc);
        }

        app.project.save();
        log("\nSAVED. precomps changed: " + touched.length);
    } catch (err) {
        log("ERROR: " + err.toString() + " @line " + (err.line || "?"));
    }
    var f = new File(out); f.encoding = "UTF-8"; f.open("w"); f.write(res.join("\n")); f.close();
    var d = new File(out + ".done"); d.open("w"); d.write("1"); d.close();
})();
