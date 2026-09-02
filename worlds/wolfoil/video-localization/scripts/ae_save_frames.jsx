// ae_save_frames.jsx — save full-resolution PNG frames of named comps.
//
// The heading rebuild has to be judged on PIXELS, and a full render + H.264
// encode would put the codec between the evidence and the eye.  saveFrameToPng
// writes exactly what the comp renders, losslessly, in seconds, headless.
//
// Env: AE_FRAME_PROJECT  .aep                                   (required)
//      AE_FRAME_COMPS    comp names, ';'-separated              (required)
//      AE_FRAME_TIMES    seconds, ';'-separated (default 4.69)
//      AE_FRAME_DIR      output directory                       (required)
//      AE_FRAME_TAG      filename tag (e.g. EN, IT, ITrebuilt)
// Out: <dir>/<tag>__<comp>__t<time>.png    (comp name path-sanitised)
// Run: AfterFX.exe -m -noui -r <this file>

var PROJ = $.getenv("AE_FRAME_PROJECT");
var COMPS = ($.getenv("AE_FRAME_COMPS") || "").split(";");
var TIMES = ($.getenv("AE_FRAME_TIMES") || "4.69").split(";");
var DIR = new Folder($.getenv("AE_FRAME_DIR"));
var TAG = $.getenv("AE_FRAME_TAG") || "frame";
var LOG = new File(DIR.fsName + "/_save_frames.log");

// ExtendScript File paths are URL-encoded on read-back, and a space in the
// name is the difference between a written frame and a silent no-op here --
// so the comp name loses every character that is not plainly safe.
function safe(s) { return String(s).replace(/[^A-Za-z0-9._-]/g, "_"); }
var lines = [];
app.beginSuppressDialogs();
try {
    DIR.create();
    var proj = app.open(new File(PROJ));
    for (var c = 0; c < COMPS.length; c++) {
        if (!COMPS[c]) continue;
        var comp = null;
        for (var i = 1; i <= proj.numItems; i++) {
            var it = proj.item(i);
            if (it instanceof CompItem && it.name === COMPS[c]) { comp = it; break; }
        }
        if (!comp) { lines.push("MISS " + COMPS[c]); continue; }
        for (var t = 0; t < TIMES.length; t++) {
            var tt = parseFloat(TIMES[t]);
            var stem = DIR.fsName + "/" + TAG + "__" + safe(comp.name) +
                       "__t" + TIMES[t];
            // saveFrameToPng RETURNS CLEANLY AND WRITES NOTHING in a -noui
            // session (13 Aug: exists=false every time, no exception) -- the
            // same "an API that reports success is not evidence it did
            // anything" trap this project has hit twice before.  The render
            // queue is the path that demonstrably works headless, so one
            // frame goes out as a TIFF and ffmpeg makes the PNG.
            var rq = app.project.renderQueue;
            while (rq.numItems > 0) rq.item(1).remove();
            var rqi = rq.items.add(comp);
            try { rqi.applyTemplate("Best Settings"); } catch (e2) {}
            rqi.timeSpanStart = tt;
            rqi.timeSpanDuration = 1.0 / comp.frameRate;
            var om = rqi.outputModule(1);
            om.applyTemplate("TIFF Sequence with Alpha");
            om.file = new File(stem + "_[#####].tif");
            if (rqi.status === RQItemStatus.UNQUEUED) rqi.render = true;
            try {
                rq.render();
                lines.push("RENDERED " + stem + "  status=" + rqi.status);
            } catch (e3) {
                lines.push("ERR " + comp.name + " t=" + tt + " " + e3.toString());
            }
            while (rq.numItems > 0) rq.item(1).remove();
        }
    }
} catch (e) {
    lines.push("FATAL " + e.toString());
}
app.endSuppressDialogs(false);
LOG.open("w"); LOG.write(lines.join("\n")); LOG.close();
app.quit();
