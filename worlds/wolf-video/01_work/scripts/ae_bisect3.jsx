(function(){
  var out = {error:null, layers:[], saved:[]};
  app.beginSuppressDialogs();
  try{
    var comp=null;
    for (var i=1;i<=app.project.numItems;i++){var it=app.project.item(i);
      if (it instanceof CompItem && it.name==="ES_CH_COOLANT_3-COMPOSITION"){comp=it;break;}}
    for (var li=1;li<=comp.numLayers;li++){
      var L=comp.layer(li);
      out.layers.push(li+":"+(L.enabled?"on":"off")+":"+L.name.substring(0,28));
    }
    var t = 0.04;
    comp.time = t;
    function save(tag){
      var f = new File("/Users/thomascortebeeck/wolf-oil/01_work/qc/ES/bisect_"+tag+".png");
      comp.saveFrameToPng(t, f);
      out.saved.push(tag);
    }
    save("base");
    var candidates = [];
    for (var li2=1;li2<=comp.numLayers;li2++){
      var L2=comp.layer(li2);
      if (!L2.enabled) continue;
      var nm=L2.name;
      if (L2 instanceof TextLayer || nm.indexOf("drum")>=0 || nm.indexOf("Drum")>=0) candidates.push(li2);
    }
    for (var c=0;c<candidates.length;c++){
      var idx=candidates[c];
      var L3=comp.layer(idx);
      L3.enabled=false;
      save("off"+idx);
      L3.enabled=true;
    }
  }catch(eT){out.error=String(eT);}
  app.endSuppressDialogs(false);
  function J(v){if(v===null)return "null";if(typeof v==="string"){return '"'+v.replace(/"/g,'\\"')+'"';}if(v instanceof Array){var p=[];for(var i3=0;i3<v.length;i3++)p.push(J(v[i3]));return "["+p.join(",")+"]";}var kv=[];for(var k in v)if(v.hasOwnProperty(k))kv.push('"'+k+'":'+J(v[k]));return "{"+kv.join(",")+"}";}
  var f2=new File("/Users/thomascortebeeck/wolf-oil/01_work/bisect3.json");
  f2.encoding="UTF-8";f2.open("w");f2.write(J(out));f2.close();
})();
