(function(){
  function J(v){if(v===null||v===undefined)return "null";if(typeof v==="number")return isFinite(v)?String(Math.round(v*1000)/1000):"null";if(typeof v==="boolean")return String(v);if(typeof v==="string"){var s=v,o="";for(var i=0;i<s.length;i++){var c=s.charAt(i),d=s.charCodeAt(i);if(c==='"')o+='\\"';else if(c==="\\")o+="\\\\";else if(c==="\n")o+="\\n";else if(c==="\r")o+="\\r";else if(d<32)o+="\\u"+("0000"+d.toString(16)).slice(-4);else o+=c;}return '"'+o+'"';}if(v instanceof Array){var p=[];for(var i2=0;i2<v.length;i2++)p.push(J(v[i2]));return "["+p.join(",")+"]";}var kv=[];for(var k in v)if(v.hasOwnProperty(k))kv.push(J(k)+":"+J(v[k]));return "{"+kv.join(",")+"}";}
  function walk(p, depth){
    var rec={n:p.name,m:p.matchName};
    if (p.propertyType===PropertyType.PROPERTY){
      try{var v=p.value; rec.v=(v instanceof Shape)?("Shape verts:"+v.vertices.length):v;}catch(e){rec.v="?";}
      if (p.numKeys>0) rec.k=p.numKeys;
    } else if (depth<7){
      rec.ch=[];
      for (var j=1;j<=p.numProperties;j++){try{rec.ch.push(walk(p.property(j),depth+1));}catch(e){}}
    }
    return rec;
  }
  var out={error:null};
  app.beginSuppressDialogs();
  try{
    var comp=null;
    for (var i=1;i<=app.project.numItems;i++){var it=app.project.item(i);
      if (it instanceof CompItem && it.name==="ES_CH_COOLANT_4"){comp=it;break;}}
    out.L10=walk(comp.layer(10).property("ADBE Root Vectors Group"),0);
    var L9=comp.layer(9);
    out.matteInfo={type:String(L9.trackMatteType)};
    try{ out.matteInfo.matteLayer = L9.trackMatteLayer ? (L9.trackMatteLayer.index+" "+L9.trackMatteLayer.name) : null; }catch(e){out.matteInfo.matteLayer="n/a";}
  }catch(eT){out.error=String(eT);}
  app.endSuppressDialogs(false);
  var f=new File("/Users/thomascortebeeck/wolf-oil/01_work/chip_probe.json");
  f.encoding="UTF-8";f.open("w");f.write(J(out));f.close();
})();
