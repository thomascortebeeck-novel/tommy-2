// What does After Effects call the fonts we ask for?
//
// setFontSafe needs to tell "AE substituted something else" from "AE took the
// font and reports it under a different name".  Those look identical unless you
// check, and getting it wrong either hides real substitutions or cries wolf on
// every good run.
//
//   AfterFX.exe -m -noui -r scripts\ae_font_probe.jsx
// Report: renders/_font_probe.txt

var out = [];
function L(s) { out.push(s); }

app.beginSuppressDialogs();
try {
    var names = [];
    var n = 0;
    try {
        var all = app.fonts.allFonts;
        n = all.length;
        for (var i = 0; i < all.length; i++) {
            var ps = "?";
            try { ps = String(all[i].postScriptName); } catch (e1) {}
            names.push(ps);
        }
    } catch (e) { L("app.fonts unavailable: " + e.toString()); }
    L("allFonts count = " + n);

    var want = ["Geogrotesque-LtIt", "Geogrotesque-SmBdIt", "Geogrotesque-Rg",
                "TitilliumWeb-Regular", "TitilliumWeb-SemiBold",
                "NotoSans-Regular", "NotoSans-Bold"];
    for (var w = 0; w < want.length; w++) {
        var found = false;
        for (var k = 0; k < names.length; k++) {
            if (names[k] === want[w]) { found = true; break; }
        }
        L("  listed  " + (found ? "YES" : "no ") + "  " + want[w]);
    }

    // Now actually set them on a scratch text layer and read the value back.
    var comp = app.project.items.addComp("_fontprobe", 200, 100, 1, 2, 25);
    var ly = comp.layers.addText("Xg Ага");
    var p = ly.property("Source Text");
    for (var w2 = 0; w2 < want.length; w2++) {
        var td = p.value;
        var got = "(threw)";
        try {
            var r = td.characterRange(0, 2);
            r.font = want[w2];
            p.setValue(td);
            got = String(p.value.characterRange(0, 2).font);
        } catch (e2) { got = "(threw) " + e2.toString(); }
        // The name is echoed back regardless, so it proves nothing.  The file
        // AE actually resolved to is the real evidence.
        var loc = "?", fam = "?", sty = "?";
        try {
            var cr = p.value.characterRange(0, 2);
            try { loc = String(cr.fontLocation); } catch (e3) { loc = "(n/a)"; }
            try { fam = String(cr.fontFamily); } catch (e4) {}
            try { sty = String(cr.fontStyle); } catch (e5) {}
        } catch (e6) {}
        L("  set     " + want[w2] + "  ->  " + got +
          (got === want[w2] ? "   [same]" : "   [DIFFERENT]"));
        L("          family=" + fam + " / " + sty);
        L("          file=" + loc);
    }
    comp.remove();
} catch (eTop) {
    L("FATAL " + eTop.toString());
}
app.endSuppressDialogs(false);

var f = new File((new File($.fileName)).parent.parent.fsName +
                 "/renders/_font_probe.txt");
f.encoding = "UTF-8"; f.open("w"); f.write(out.join("\n")); f.close();
app.quit();
