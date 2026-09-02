(function(){
  function J(v){if(v===null||v===undefined)return "null";if(typeof v==="number")return isFinite(v)?String(Math.round(v*1000)/1000):"null";if(typeof v==="boolean")return String(v);if(typeof v==="string"){var s=v,o="";for(var i=0;i<s.length;i++){var c=s.charAt(i),d=s.charCodeAt(i);if(c==='"')o+='\\"';else if(c==="\\")o+="\\\\";else if(c==="\n")o+="\\n";else if(c==="\r")o+="\\r";else if(d<32)o+="\\u"+("0000"+d.toString(16)).slice(-4);else o+=c;}return '"'+o+'"';}if(v instanceof Array){var p=[];for(var i2=0;i2<v.length;i2++)p.push(J(v[i2]));return "["+p.join(",")+"]";}var kv=[];for(var k in v)if(v.hasOwnProperty(k))kv.push(J(k)+":"+J(v[k]));return "{"+kv.join(",")+"}";}
  var out = {error: null};
  app.beginSuppressDialogs();
  try {
    var PROJ = "/Users/thomascortebeeck/wolf-oil/00_source/aep_sources/EN_CH_AMF_2026_Product Display_Motion graphics_Coolant_Gear oil_IDLE folder/ES_CH_AMF_2026_Product Display_Motion graphics_Coolant_Gear oil_IDLE.aep";
    if (!app.project || !app.project.file || app.project.file.fsName !== PROJ) {
      try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch(e1) {}
      app.open(new File(PROJ));
    }
    function walk(prop, depth){
      var rec = {name: prop.name, match: prop.matchName};
      if (prop.propertyType === PropertyType.PROPERTY) {
        try { rec.value = prop.value; } catch(e) { rec.value = "?"; }
        rec.keys = prop.numKeys;
        try { if (prop.expression) rec.expr = String(prop.expression).substring(0,150); } catch(e){}
      } else if (depth < 6) {
        rec.children = [];
        for (var i = 1; i <= prop.numProperties; i++) {
          try { rec.children.push(walk(prop.property(i), depth+1)); } catch(e){}
        }
      }
      return rec;
    }
    var comp = null;
    for (var i=1;i<=app.project.numItems;i++){var it=app.project.item(i);
      if (it instanceof CompItem && it.name==="ES_CH_COOLANT_1-PURPOSE"){comp=it;break;}}
    if (!comp) { out.error = "comp not found"; }
    else {
      var L = comp.layer(6);
      out.layer = L.name;
      out.anims = walk(L.property("ADBE Text Properties").property("ADBE Text Animators"), 0);
      var td = L.property("Source Text").value;
      out.leading = td.autoLeading ? "auto" : td.leading;
      out.boxText = td.boxText;
    }
  } catch(eTop) { out.error = String(eTop); }
  app.endSuppressDialogs(false);
  var f = new File("/Users/thomascortebeeck/wolf-oil/01_work/anim_probe.json");
  f.encoding="UTF-8"; f.open("w"); f.write(J(out)); f.close();
})();
