// FR RA_1 pass 2: fontSize + width already match the delivered frame exactly
// (widest line x 442-1717 in both). Only the LEADING is wrong - the fitter left
// it at 150 source px while the delivered line pitch is 134 COMP px
// (= 124.5 source at these layers' 107.62% scale), so the 4-line title block
// measured 805 comp px tall against the delivered 491.
// Leading is iterated against the MEASURED comp-space block height, so it
// self-calibrates and needs no assumption about scale.
// Layers are matte-revealed (trackMatte 5012/5013) => NOT moved, per the
// hard rule; position is only reported so the frame check can judge it.
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/fix_fr_ra1_leading_out.txt";
    var res = [];
    function log(s) { res.push(s); }
    function findComp(sub) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name.indexOf(sub) >= 0) return it;
        }
        return null;
    }
    function stOf(ly) { try { return ly.property("ADBE Text Properties").property("ADBE Text Document"); } catch (e) { return null; } }
    try {
        var comp = findComp("CAT+DATA_Range Analyzer_1");
        var T = 19.0;
        comp.time = T;

        function rectComp(ly) {
            var r = ly.sourceRectAtTime(T, false);
            var tl = ly.sourcePointToComp([r.left, r.top]);
            var br = ly.sourcePointToComp([r.left + r.width, r.top + r.height]);
            return { x0: tl[0], x1: br[0], y0: tl[1], y1: br[1], h: br[1] - tl[1], w: br[0] - tl[0] };
        }
        function setLead(st, v) {
            var d = st.value;
            var cr = d.characterRange(0, d.text.length);
            cr.autoLeading = false;
            cr.leading = v;
            st.setValue(d);
        }
        // L6: 4 lines, delivered block height 491 comp px (y 878-1369)
        // L5: 2 lines, delivered block height 225 comp px (y 1423-1648)
        var jobs = [[6, 491], [5, 225]];
        for (var j = 0; j < jobs.length; j++) {
            var li = jobs[j][0], target = jobs[j][1];
            var ly = comp.layer(li), st = stOf(ly);
            var before = rectComp(ly);
            var lead = st.value.leading;
            log("L" + li + " before: lead=" + lead + " h=" + before.h.toFixed(0) + " target=" + target);
            var it = 0;
            while (it < 20) {
                var cur = rectComp(ly);
                if (Math.abs(cur.h - target) <= 8) break;
                var nLines = (st.value.text.split(/[\r\x03]/).length);
                // block height = (n-1)*pitch + glyphBox; solve pitch from the delta
                var dPitch = (target - cur.h) / (nLines - 1);
                lead = lead + dPitch / 1.0762; // comp px -> source px
                lead = Math.max(40, Math.min(400, lead));
                setLead(st, lead);
                it++;
            }
            var after = rectComp(ly);
            log("L" + li + " after: lead=" + st.value.leading.toFixed(1) +
                " h=" + after.h.toFixed(0) + " compY " + after.y0.toFixed(0) + "-" + after.y1.toFixed(0) +
                " x " + after.x0.toFixed(0) + "-" + after.x1.toFixed(0) + " (iters=" + it + ")");
        }
        log("DELIVERED for comparison: L6 y 878-1369 x 442-1717 | L5 y 1423-1648 (lines w 1234 / 353)");
        app.project.save();
        log("SAVED");
    } catch (eAll) { log("ERROR " + eAll.toString()); }
    try {
        var f = new File(out); f.encoding = "UTF-8"; f.open("w"); f.write(res.join("\n")); f.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
