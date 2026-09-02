(function(){
  function J(v){if(v===null||v===undefined)return "null";if(typeof v==="number")return isFinite(v)?String(Math.round(v*1000)/1000):"null";if(typeof v==="boolean")return String(v);if(typeof v==="string"){var s=v,o="";for(var i=0;i<s.length;i++){var c=s.charAt(i),d=s.charCodeAt(i);if(c==='"')o+='\\"';else if(c==="\\")o+="\\\\";else if(c==="\n")o+="\\n";else if(c==="\r")o+="\\r";else if(d<32)o+="\\u"+("0000"+d.toString(16)).slice(-4);else o+=c;}return '"'+o+'"';}if(v instanceof Array){var p=[];for(var i2=0;i2<v.length;i2++)p.push(J(v[i2]));return "["+p.join(",")+"]";}var kv=[];for(var k in v)if(v.hasOwnProperty(k))kv.push(J(k)+":"+J(v[k]));return "{"+kv.join(",")+"}";}
  var out={error:null, layers:[]};
  app.beginSuppressDialogs();
  try{
    var comp=null;
    for (var i=1;i<=app.project.numItems;i++){var it=app.project.item(i);
      if (it instanceof CompItem && it.name==="ES_CH_COOLANT_3-COMPOSITION"){comp=it;break;}}
    var idxs=[4,17];
    for (var x=0;x<idxs.length;x++){
      var L=comp.layer(idxs[x]);
      var rec={index:idxs[x], name:L.name.substring(0,30)};
      var pos=L.property("ADBE Transform Group").property("ADBE Position");
      rec.layerPos={v:pos.numKeys?null:pos.value, k:pos.numKeys, kv:[]};
      for(var k1=1;k1<=Math.min(pos.numKeys,6);k1++)rec.layerPos.kv.push([pos.keyTime(k1),pos.keyValue(k1)]);
      try{if(pos.expression)rec.layerPos.expr=String(pos.expression).substring(0,200);}catch(e){}
      rec.anims=[];
      var anims=L.property("ADBE Text Properties").property("ADBE Text Animators");
      for (var a=1;a<=anims.numProperties;a++){
        var an=anims.property(a);
        var arec={name:an.name};
        try{
          var pp=an.property("ADBE Text Animator Properties").property("ADBE Text Position 3D");
          arec.pos={v:pp.numKeys?null:pp.value,k:pp.numKeys,kv:[]};
          for(var k2=1;k2<=Math.min(pp.numKeys,6);k2++)arec.pos.kv.push([pp.keyTime(k2),pp.keyValue(k2)]);
          try{if(pp.expression)arec.expr=String(pp.expression).substring(0,300);}catch(e){}
        }catch(e2){}
        try{
          var sel=an.property("ADBE Text Selectors").property(1);
          arec.off=sel.property("ADBE Text Percent Offset").value;
          arec.startK=sel.property("ADBE Text Percent Start").numKeys;
          var adv=sel.property("ADBE Text Range Advanced");
          arec.basedOn=adv.property("ADBE Text Range Type2").value;
        }catch(e3){}
        rec.anims.push(arec);
      }
      out.layers.push(rec);
    }
  }catch(eT){out.error=String(eT);}
  app.endSuppressDialogs(false);
  var f=new File("/Users/thomascortebeeck/wolf-oil/01_work/l4_probe.json");
  f.encoding="UTF-8";f.open("w");f.write(J(out));f.close();
})();
