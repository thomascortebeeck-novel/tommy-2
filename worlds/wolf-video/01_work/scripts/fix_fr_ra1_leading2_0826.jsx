// FR RA_1 pass 3. Pass 2 iterated AE's sourceRect height against numbers
// measured as INK on the delivered frame - two different things: sourceRect
// includes the full line box (ascender+descender padding), ink does not, and
// AE also clamps line height, so L5 could never converge (20 iters, no match).
// The invariant that IS comparable is the line PITCH: delivered = 134 comp px
// = 125 source px at these layers' 107.62% scale. Set it directly; the render
// is the arbiter (ink measured off the frame afterwards).
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/fix_fr_ra1_leading2_out.txt";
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
        var LEAD = 125; // source px -> 134.5 comp px pitch, the delivered value
        var ls = [6, 5];
        for (var i = 0; i < ls.length; i++) {
            var ly = comp.layer(ls[i]), st = stOf(ly);
            var d = st.value;
            var cr = d.characterRange(0, d.text.length);
            cr.autoLeading = false;
            cr.leading = LEAD;
            st.setValue(d);
            var r = ly.sourceRectAtTime(T, false);
            var tl = ly.sourcePointToComp([r.left, r.top]);
            var br = ly.sourcePointToComp([r.left + r.width, r.top + r.height]);
            log("L" + ls[i] + " lead=" + st.value.leading + " sz=" + st.value.fontSize.toFixed(1) +
                " compRect x " + tl[0].toFixed(0) + "-" + br[0].toFixed(0) +
                " y " + tl[1].toFixed(0) + "-" + br[1].toFixed(0) +
                " | " + st.value.text.replace(/[\r\x03]/g, "/"));
        }
        app.project.save();
        log("SAVED - render is the arbiter");
    } catch (eAll) { log("ERROR " + eAll.toString()); }
    try {
        var f = new File(out); f.encoding = "UTF-8"; f.open("w"); f.write(res.join("\n")); f.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
