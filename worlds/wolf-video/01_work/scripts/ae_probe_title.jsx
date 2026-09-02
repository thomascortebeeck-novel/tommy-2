(function(){
  function J(v){if(v===null||v===undefined)return "null";if(typeof v==="number")return isFinite(v)?String(Math.round(v*1000)/1000):"null";if(typeof v==="boolean")return String(v);if(typeof v==="string"){var s=v,o="";for(var i=0;i<s.length;i++){var c=s.charAt(i),d=s.charCodeAt(i);if(c==='"')o+='\\"';else if(c==="\\")o+="\\\\";else if(c==="\n")o+="\\n";else if(c==="\r")o+="\\r";else if(d<32)o+="\\u"+("0000"+d.toString(16)).slice(-4);else o+=c;}return '"'+o+'"';}if(v instanceof Array){var p=[];for(var i2=0;i2<v.length;i2++)p.push(J(v[i2]));return "["+p.join(",")+"]";}var kv=[];for(var k in v)if(v.hasOwnProperty(k))kv.push(J(k)+":"+J(v[k]));return "{"+kv.join(",")+"}";}
  function keysOf(prop){
    var o={n:prop.numKeys,keys:[]};
    for(var k=1;k<=Math.min(prop.numKeys,8);k++){
      o.keys.push({t:prop.keyTime(k),v:prop.keyValue(k)});
    }
    if(prop.numKeys===0){o.v=prop.value;}
    return o;
  }
  var comp=null;
  for(var i=1;i<=app.project.numItems;i++){var it=app.project.item(i);if(it instanceof CompItem&&it.id===7403){comp=it;break;}}
  var out={comp:comp.name,layers:[]};
  for(var li=1;li<=comp.numLayers;li++){
    var L=comp.layer(li);
    var rec={index:li,name:L.name,inPoint:L.inPoint,outPoint:L.outPoint,startTime:L.startTime,blend:String(L.blendingMode),
             pos:keysOf(L.property("Position")),scale:keysOf(L.property("Scale")),opacity:keysOf(L.property("Opacity")),
             anchor:keysOf(L.property("Anchor Point")),effects:[],masks:L.property("ADBE Mask Parade")?L.property("ADBE Mask Parade").numProperties:0};
    var fx=L.property("ADBE Effect Parade");
    if(fx){for(var e=1;e<=fx.numProperties;e++){rec.effects.push(fx.property(e).name+" ["+fx.property(e).matchName+"]");}}
    out.layers.push(rec);
  }
  var f=new File("/Users/thomascortebeeck/wolf-oil/01_work/title_probe.json");
  f.encoding="UTF-8";f.open("w");f.write(J(out));f.close();
})();
