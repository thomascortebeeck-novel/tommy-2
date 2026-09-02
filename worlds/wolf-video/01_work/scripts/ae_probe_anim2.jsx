(function(){
  function J(v){if(v===null||v===undefined)return "null";if(typeof v==="number")return isFinite(v)?String(Math.round(v*1000)/1000):"null";if(typeof v==="boolean")return String(v);if(typeof v==="string"){var s=v,o="";for(var i=0;i<s.length;i++){var c=s.charAt(i),d=s.charCodeAt(i);if(c==='"')o+='\\"';else if(c==="\\")o+="\\\\";else if(c==="\n")o+="\\n";else if(c==="\r")o+="\\r";else if(d<32)o+="\\u"+("0000"+d.toString(16)).slice(-4);else o+=c;}return '"'+o+'"';}if(v instanceof Array){var p=[];for(var i2=0;i2<v.length;i2++)p.push(J(v[i2]));return "["+p.join(",")+"]";}var kv=[];for(var k in v)if(v.hasOwnProperty(k))kv.push(J(k)+":"+J(v[k]));return "{"+kv.join(",")+"}";}
  var out = {error: null, layers: []};
  app.beginSuppressDialogs();
  try {
    var PROJ = "/Users/thomascortebeeck/wolf-oil/00_source/aep_sources/EN_CH_AMF_2026_Product Display_Motion graphics_Coolant_Gear oil_IDLE folder/ES_CH_AMF_2026_Product Display_Motion graphics_Coolant_Gear oil_IDLE.aep";
    if (!app.project || !app.project.file || app.project.file.fsName !== PROJ) {
      try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch(e1) {}
      app.open(new File(PROJ));
    }
    var comp = null;
    for (var i=1;i<=app.project.numItems;i++){var it=app.project.item(i);
      if (it instanceof CompItem && it.name==="ES_CH_COOLANT_5-COOLANT"){comp=it;break;}}
    if (!comp) { out.error = "comp not found"; }
    else {
      var L = comp.layer(5);
      var anims = L.property("ADBE Text Properties").property("ADBE Text Animators");
      var rec = {layer: L.name, animators: []};
      for (var a = 1; a <= anims.numProperties; a++) {
        var an = anims.property(a);
        var arec = {name: an.name, selectors: [], props: []};
        var sels = an.property("ADBE Text Selectors");
        for (var s = 1; s <= sels.numProperties; s++) {
          var sel = sels.property(s);
          var srec = {name: sel.name};
          try {
            srec.startPct = sel.property("ADBE Text Percent Start").value;
            srec.startKeys = sel.property("ADBE Text Percent Start").numKeys;
            srec.endPct = sel.property("ADBE Text Percent End").value;
            srec.endKeys = sel.property("ADBE Text Percent End").numKeys;
            srec.startIdx = sel.property("ADBE Text Index Start").value;
            srec.endIdx = sel.property("ADBE Text Index End").value;
            var adv = sel.property("ADBE Text Range Advanced");
            srec.units = adv.property("ADBE Text Range Units").value;
            srec.basedOn = adv.property("ADBE Text Range Type2").value;
          } catch (eS) { srec.err = String(eS); }
          arec.selectors.push(srec);
        }
        var props = an.property("ADBE Text Animator Properties");
        for (var p = 1; p <= props.numProperties; p++) {
          var pp = props.property(p);
          try {
            if (pp.matchName === "ADBE Text Fill Color" || pp.matchName === "ADBE Text Opacity" ||
                pp.matchName === "ADBE Text Position 3D" || pp.matchName === "ADBE Text Fill Brightness") {
              arec.props.push({m: pp.matchName, v: pp.value, keys: pp.numKeys});
            }
          } catch (eP) {}
        }
        rec.animators.push(arec);
      }
      out.layers.push(rec);
    }
  } catch(eTop) { out.error = String(eTop); }
  app.endSuppressDialogs(false);
  var f = new File("/Users/thomascortebeeck/wolf-oil/01_work/anim_probe2.json");
  f.encoding="UTF-8"; f.open("w"); f.write(J(out)); f.close();
})();
