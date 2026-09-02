(function(){
  function J(v){if(v===null||v===undefined)return "null";if(typeof v==="number")return isFinite(v)?String(Math.round(v*10000)/10000):"null";if(typeof v==="boolean")return String(v);if(typeof v==="string"){var s=v,o="";for(var i=0;i<s.length;i++){var c=s.charAt(i),d=s.charCodeAt(i);if(c==='"')o+='\\"';else if(c==="\\")o+="\\\\";else if(c==="\n")o+="\\n";else if(c==="\r")o+="\\r";else if(d<32)o+="\\u"+("0000"+d.toString(16)).slice(-4);else o+=c;}return '"'+o+'"';}if(v instanceof Array){var p=[];for(var i2=0;i2<v.length;i2++)p.push(J(v[i2]));return "["+p.join(",")+"]";}var kv=[];for(var k in v)if(v.hasOwnProperty(k))kv.push(J(k)+":"+J(v[k]));return "{"+kv.join(",")+"}";}
  function dumpTD(td, crIdx){
    var rec = {};
    var props = td.reflect.properties;
    for (var i = 0; i < props.length; i++) {
      var name = props[i].name;
      if (name === "__proto__" || name === "reflect") continue;
      try {
        var v = td[name];
        if (typeof v === "function") continue;
        if (v instanceof Array) rec[name] = v;
        else if (typeof v === "object" && v !== null) rec[name] = String(v);
        else rec[name] = v;
      } catch(e) { rec[name] = "ERR"; }
    }
    try {
      var cr = td.characterRange(crIdx, crIdx+1);
      var crRec = {};
      var cps = cr.reflect.properties;
      for (var j = 0; j < cps.length; j++) {
        var n2 = cps[j].name;
        if (n2 === "__proto__" || n2 === "reflect") continue;
        try {
          var v2 = cr[n2];
          if (typeof v2 === "function") continue;
          if (v2 instanceof Array) crRec[n2] = v2;
          else if (typeof v2 === "object" && v2 !== null) crRec[n2] = String(v2);
          else crRec[n2] = v2;
        } catch(e2) { crRec[n2] = "ERR"; }
      }
      rec._charRange = crRec;
    } catch(e3) {}
    return rec;
  }
  var out = {error:null};
  app.beginSuppressDialogs();
  try {
    var PROJ_EN = "/Users/thomascortebeeck/wolf-oil/00_source/aep_sources/EN_CH_AMF_2026_Product Display_Motion graphics_Coolant_Gear oil_IDLE folder/CH_AMF_2026_Product Display_Motion graphics_Coolant_Gear oil_IDLE.aep";
    try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch(e0) {}
    app.open(new File(PROJ_EN));
    for (var i=1;i<=app.project.numItems;i++){var it=app.project.item(i);
      if (it instanceof CompItem && it.name==="EN_CH_COOLANT_4"){
        out.EN = dumpTD(it.layer(9).property("Source Text").value, 2);
        break;
      }}
    var PROJ_ES = "/Users/thomascortebeeck/wolf-oil/00_source/aep_sources/EN_CH_AMF_2026_Product Display_Motion graphics_Coolant_Gear oil_IDLE folder/ES_CH_AMF_2026_Product Display_Motion graphics_Coolant_Gear oil_IDLE.aep";
    try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch(e1) {}
    app.open(new File(PROJ_ES));
    for (var i2=1;i2<=app.project.numItems;i2++){var it2=app.project.item(i2);
      if (it2 instanceof CompItem && it2.name==="ES_CH_COOLANT_4"){
        out.ES = dumpTD(it2.layer(9).property("Source Text").value, 2);
        break;
      }}
  } catch(eT){out.error=String(eT);}
  app.endSuppressDialogs(false);
  var f=new File("/Users/thomascortebeeck/wolf-oil/01_work/td_probe.json");
  f.encoding="UTF-8";f.open("w");f.write(J(out));f.close();
})();
