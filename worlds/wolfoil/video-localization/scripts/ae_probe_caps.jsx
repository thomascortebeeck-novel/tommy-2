// Why does the applied NL layer render small caps when every RUN says ALL?
// Reads the true per-character state of EN_CH_COOLANT_8 layer 6 in the
// applied NL project, then tries setting FONT_ALL_CAPS and reads it back.
// Result -> inventory/_caps_probe.txt
var BASE = new File($.fileName).parent.parent.fsName;
var out = [];
function L(s) { out.push(String(s)); }
app.beginSuppressDialogs();
try {
    var proj = app.open(new File(BASE + "/ae-work/CH_Product_Coolant_Gear_NL.aep"));
    var comp = null;
    for (var i = 1; i <= proj.numItems; i++) {
        var it = proj.item(i);
        if (it instanceof CompItem && it.name === "EN_CH_COOLANT_8") { comp = it; break; }
    }
    if (!comp) { L("NO COMP"); } else {
        var ly = comp.layer(6);
        var p = ly.property("Source Text");
        var td = p.value;
        var txt = td.text;
        L("text: " + txt.substring(0, 60).replace(/[\r\n\x03]/g, "|"));
        L("enum ALL=" + FontCapsOption.FONT_ALL_CAPS +
          " SMALL=" + FontCapsOption.FONT_SMALL_CAPS +
          " NORMAL=" + FontCapsOption.FONT_NORMAL_CAPS);
        var probes = [0, 5, 24, 27, 33, 45, 55, 75, 90];
        for (var k = 0; k < probes.length; k++) {
            var idx = probes[k];
            if (idx >= txt.length - 1) continue;
            try {
                var cr = td.characterRange(idx, idx + 1);
                L("ch " + idx + " '" + txt.charAt(idx) + "' size=" + cr.fontSize +
                  " caps=" + cr.fontCapsOption + " font=" + cr.font);
            } catch (e1) { L("ch " + idx + " ERR " + e1.toString()); }
        }
        // now force ALL_CAPS on the whole layer and read back
        try {
            var td2 = p.value;
            var all = td2.characterRange(0, txt.length);
            all.fontCapsOption = FontCapsOption.FONT_ALL_CAPS;
            p.setValue(td2);
            var td3 = p.value;
            L("after set: ch5 caps=" + td3.characterRange(5, 6).fontCapsOption +
              " ch33 caps=" + td3.characterRange(33, 34).fontCapsOption);
        } catch (e2) { L("SET ERR " + e2.toString()); }
    }
} catch (e) { L("FATAL " + e.toString()); }
var f = new File(BASE + "/inventory/_caps_probe.txt");
f.encoding = "UTF-8"; f.open("w"); f.write(out.join("\n")); f.close();
app.endSuppressDialogs(false);
app.quit();
