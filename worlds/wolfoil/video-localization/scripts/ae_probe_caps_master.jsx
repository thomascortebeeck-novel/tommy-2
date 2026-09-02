// Read-only probe of the DESIGNER MASTER: per-character caps state of
// EN_CH_COOLANT_8 layer 6.  Result -> inventory/_caps_probe_master.txt
var BASE = new File($.fileName).parent.parent.fsName;
var out = [];
function L(s) { out.push(String(s)); }
app.beginSuppressDialogs();
try {
    var proj = app.open(new File(
        "C:/Users/ThomasCortebeeck/Downloads/CH_AMF_2026_Product Display_Motion graphics_Coolant_Gear oil_IDLE.aep"));
    var comp = null;
    for (var i = 1; i <= proj.numItems; i++) {
        var it = proj.item(i);
        if (it instanceof CompItem && it.name === "EN_CH_COOLANT_8") { comp = it; break; }
    }
    if (!comp) {
        L("NO COMP");
    } else {
        var ly = comp.layer(6);
        var td = ly.property("Source Text").value;
        var txt = td.text;
        L("text: " + txt.substring(0, 60).replace(/[\r\n\x03]/g, "|"));
        L("enum ALL=" + FontCapsOption.FONT_ALL_CAPS +
          " SMALL=" + FontCapsOption.FONT_SMALL_CAPS +
          " NORMAL=" + FontCapsOption.FONT_NORMAL_CAPS);
        var probes = [0, 5, 20, 30, 40, 60, 80];
        for (var k = 0; k < probes.length; k++) {
            var idx = probes[k];
            if (idx >= txt.length - 1) continue;
            try {
                var cr = td.characterRange(idx, idx + 1);
                L("ch " + idx + " '" + txt.charAt(idx) + "' size=" + cr.fontSize +
                  " caps=" + cr.fontCapsOption + " font=" + cr.font);
            } catch (e1) { L("ch " + idx + " ERR " + e1.toString()); }
        }
    }
} catch (e) { L("FATAL " + e.toString()); }
var f = new File(BASE + "/inventory/_caps_probe_master.txt");
f.encoding = "UTF-8"; f.open("w"); f.write(out.join("\n")); f.close();
app.endSuppressDialogs(false);
app.quit();
