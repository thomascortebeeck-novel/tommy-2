(function(){
  function J(v){if(v===null||v===undefined)return "null";if(typeof v==="number")return isFinite(v)?String(Math.round(v*1000)/1000):"null";if(typeof v==="boolean")return String(v);if(typeof v==="string"){var s=v,o="";for(var i=0;i<s.length;i++){var c=s.charAt(i),d=s.charCodeAt(i);if(c==='"')o+='\\"';else if(c==="\\")o+="\\\\";else if(c==="\n")o+="\\n";else if(c==="\r")o+="\\r";else if(d<32)o+="\\u"+("0000"+d.toString(16)).slice(-4);else o+=c;}return '"'+o+'"';}if(v instanceof Array){var p=[];for(var i2=0;i2<v.length;i2++)p.push(J(v[i2]));return "["+p.join(",")+"]";}var kv=[];for(var k in v)if(v.hasOwnProperty(k))kv.push(J(k)+":"+J(v[k]));return "{"+kv.push?kv.join(","):kv.join(",");}
  function J2(v){if(v===null||v===undefined)return "null";if(typeof v==="number")return isFinite(v)?String(Math.round(v*1000)/1000):"null";if(typeof v==="boolean")return String(v);if(typeof v==="string"){var s=v,o="";for(var i=0;i<s.length;i++){var c=s.charAt(i),d=s.charCodeAt(i);if(c==='"')o+='\\"';else if(c==="\\")o+="\\\\";else if(c==="\n")o+="\\n";else if(c==="\r")o+="\\r";else if(d<32)o+="\\u"+("0000"+d.toString(16)).slice(-4);else o+=c;}return '"'+o+'"';}if(v instanceof Array){var p=[];for(var i3=0;i3<v.length;i3++)p.push(J2(v[i3]));return "["+p.join(",")+"]";}var kv2=[];for(var k2 in v)if(v.hasOwnProperty(k2))kv2.push(J2(k2)+":"+J2(v[k2]));return "{"+kv2.join(",")+"}";}
  function walkProp(p, depth){
    var rec={n:p.name,m:p.matchName};
    if (p.propertyType===PropertyType.PROPERTY){
      try{rec.v=p.value;}catch(e){rec.v="?";}
      rec.k=p.numKeys;
      if (p.numKeys>0){rec.kv=[];for(var i=1;i<=Math.min(p.numKeys,6);i++)rec.kv.push([p.keyTime(i),p.keyValue(i)]);}
      try{if(p.expression&&p.expression!=="")rec.expr=String(p.expression).substring(0,400);}catch(e){}
    } else if (depth<5){
      rec.ch=[];
      for (var j=1;j<=p.numProperties;j++){try{rec.ch.push(walkProp(p.property(j),depth+1));}catch(e){}}
    }
    return rec;
  }
  var out={error:null};
  app.beginSuppressDialogs();
  try{
    var comp=null;
    for (var i=1;i<=app.project.numItems;i++){var it=app.project.item(i);
      if (it instanceof CompItem && it.name==="ES_CH_COOLANT_4"){comp=it;break;}}
    var L=comp.layer(9);
    out.blend=String(L.blendingMode);
    out.matte=String(L.trackMatteType);
    out.opacity=walkProp(L.property("ADBE Transform Group").property("ADBE Opacity"),0);
    out.effects=walkProp(L.property("ADBE Effect Parade"),0);
    out.masks=walkProp(L.property("ADBE Mask Parade"),0);
    out.styles=null;
    try{out.styles=walkProp(L.property("ADBE Layer Styles"),0);}catch(e){}
  }catch(eT){out.error=String(eT);}
  app.endSuppressDialogs(false);
  var f=new File("/Users/thomascortebeeck/wolf-oil/01_work/fx_probe.json");
  f.encoding="UTF-8";f.open("w");f.write(J2(out));f.close();
})();
