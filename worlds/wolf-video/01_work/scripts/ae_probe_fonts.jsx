// Check which of our required fonts AE's font engine can resolve.
(function () {
    var WORK_DIR = File($.fileName).parent.parent.fsName;
    var names = ["AndaleMono", "Titillium-Regular", "Titillium-Semibold", "Titillium-Light",
                 "NotoSans-Regular", "NotoSans-SemiBold", "NotoSans-Light"];
    var lines = [];
    try {
        for (var i = 0; i < names.length; i++) {
            var found = null;
            try {
                var arr = app.fonts.getFontsByPostScriptName(names[i]);
                if (arr && arr.length) found = arr[0].location;
            } catch (e1) { found = "ERR:" + e1; }
            lines.push(names[i] + " => " + (found ? String(found) : "NOT FOUND"));
        }
    } catch (e) { lines.push("fatal: " + e); }
    try {
        var fo = new File(WORK_DIR + "/font_probe.txt");
        fo.encoding = "UTF-8"; fo.open("w"); fo.write(lines.join("\n")); fo.close();
        var d = new File(WORK_DIR + "/ae_probe_fonts_done.txt");
        d.open("w"); d.write("done"); d.close();
    } catch (e2) {}
})();
