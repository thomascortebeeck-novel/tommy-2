(function(){
  function J(v){if(v===null||v===undefined)return "null";if(typeof v==="number")return isFinite(v)?String(Math.round(v*1000)/1000):"null";if(typeof v==="boolean")return String(v);if(typeof v==="string"){var s=v,o="";for(var i=0;i<s.length;i++){var c=s.charAt(i),d=s.charCodeAt(i);if(c==='"')o+='\\"';else if(c==="\\")o+="\\\\";else if(c==="\n")o+="\\n";else if(c==="\r")o+="\\r";else if(d<32)o+="\\u"+("0000"+d.toString(16)).slice(-4);else o+=c;}return '"'+o+'"';}if(v instanceof Array){var p=[];for(var i2=0;i2<v.length;i2++)p.push(J(v[i2]));return "["+p.join(",")+"]";}var kv=[];for(var k in v)if(v.hasOwnProperty(k))kv.push(J(k)+":"+J(v[k]));return "{"+kv.join(",")+"}";}
  var out={error:null, groups:[]};
  app.beginSuppressDialogs();
  try{
    var comp=null;
    for (var i=1;i<=app.project.numItems;i++){var it=app.project.item(i);
      if (it instanceof CompItem && it.name==="ES_CH_COOLANT_19"){comp=it;break;}}
    var L=comp.layer(8);
    out.layerName=L.name;
    out.pos=L.property("ADBE Transform Group").property("ADBE Position").value;
    out.scale=L.property("ADBE Transform Group").property("ADBE Scale").value;
    out.anchor=L.property("ADBE Transform Group").property("ADBE Anchor Point").value;
    var root=L.property("ADBE Root Vectors Group");
    for (var g=1; g<=root.numProperties; g++){
      var grp=root.property(g);
      var grec={name:grp.name, match:grp.matchName, paths:[]};
      try{
        var xf=grp.property("ADBE Vector Transform Group");
        grec.gpos=xf.property("ADBE Vector Position").value;
        grec.gscale=xf.property("ADBE Vector Scale").value;
        grec.ganchor=xf.property("ADBE Vector Anchor").value;
      }catch(e){}
      try{
        var cont=grp.property("ADBE Vectors Group");
        for (var c2=1; c2<=cont.numProperties; c2++){
          var el=cont.property(c2);
          if (el.matchName==="ADBE Vector Shape - Group"){
            var sp=el.property("ADBE Vector Shape");
            var sh=sp.value;
            grec.paths.push({keys:sp.numKeys, closed:sh.closed, verts:sh.vertices});
          } else if (el.matchName==="ADBE Vector Shape - Rect"){
            grec.paths.push({rect:true, size:el.property("ADBE Vector Rect Size").value, rpos:el.property("ADBE Vector Rect Position").value});
          }
        }
      }catch(e2){}
      out.groups.push(grec);
    }
    // also text layer L7 baselineLocs comp-space
    var TL=comp.layer(7);
    var td=TL.property("Source Text").value;
    var bls=td.baselineLocs;
    var lines=[];
    for (var b=0;b+3<bls.length;b+=4){
      var p0=TL.sourcePointToComp([bls[b],bls[b+1]]);
      var p1=TL.sourcePointToComp([bls[b+2],bls[b+3]]);
      lines.push([Math.round(p0[0]),Math.round(p0[1]),Math.round(p1[0]),Math.round(p1[1])]);
    }
    out.textBaselines=lines;
  }catch(eT){out.error=String(eT);}
  app.endSuppressDialogs(false);
  var f=new File("/Users/thomascortebeeck/wolf-oil/01_work/banner_probe.json");
  f.encoding="UTF-8";f.open("w");f.write(J(out));f.close();
})();
