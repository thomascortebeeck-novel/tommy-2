(function(){
  function J(v){if(v===null||v===undefined)return "null";if(typeof v==="number")return isFinite(v)?String(Math.round(v*1000)/1000):"null";if(typeof v==="boolean")return String(v);if(typeof v==="string"){var s=v,o="";for(var i=0;i<s.length;i++){var c=s.charAt(i),d=s.charCodeAt(i);if(c==='"')o+='\\"';else if(c==="\\")o+="\\\\";else if(c==="\n")o+="\\n";else if(c==="\r")o+="\\r";else if(d<32)o+="\\u"+("0000"+d.toString(16)).slice(-4);else o+=c;}return '"'+o+'"';}if(v instanceof Array){var p=[];for(var i2=0;i2<v.length;i2++)p.push(J(v[i2]));return "["+p.join(",")+"]";}var kv=[];for(var k in v)if(v.hasOwnProperty(k))kv.push(J(k)+":"+J(v[k]));return "{"+kv.join(",")+"}";}
  var out = {error:null, layers:[]};
  app.beginSuppressDialogs();
  try {
    var comp=null;
    for (var i=1;i<=app.project.numItems;i++){var it=app.project.item(i);
      if (it instanceof CompItem && it.name==="ES_CH_COOLANT_4"){comp=it;break;}}
    if(!comp){out.error="comp not found";}
    else {
      var idxs=[5,7,9,12];
      for (var x=0;x<idxs.length;x++){
        var L=comp.layer(idxs[x]);
        var rec={index:idxs[x], name:L.name.substring(0,40), animators:[]};
        var anims=L.property("ADBE Text Properties").property("ADBE Text Animators");
        for (var a=1;a<=anims.numProperties;a++){
          var an=anims.property(a);
          var arec={name:an.name, sel:[], props:[]};
          var sels=an.property("ADBE Text Selectors");
          for (var s=1;s<=sels.numProperties;s++){
            var sel=sels.property(s);
            var srec={};
            try{
              var ps=sel.property("ADBE Text Percent Start"), pe=sel.property("ADBE Text Percent End"), po=sel.property("ADBE Text Percent Offset");
              srec.start={v:ps.value,k:ps.numKeys,kv:[]}; for(var k1=1;k1<=Math.min(ps.numKeys,6);k1++)srec.start.kv.push([ps.keyTime(k1),ps.keyValue(k1)]);
              srec.end={v:pe.value,k:pe.numKeys,kv:[]}; for(var k2=1;k2<=Math.min(pe.numKeys,6);k2++)srec.end.kv.push([pe.keyTime(k2),pe.keyValue(k2)]);
              srec.offset={v:po.value,k:po.numKeys,kv:[]}; for(var k3=1;k3<=Math.min(po.numKeys,6);k3++)srec.offset.kv.push([po.keyTime(k3),po.keyValue(k3)]);
              var adv=sel.property("ADBE Text Range Advanced");
              srec.units=adv.property("ADBE Text Range Units").value;
              srec.basedOn=adv.property("ADBE Text Range Type2").value;
            }catch(eS){srec.err=String(eS);}
            arec.sel.push(srec);
          }
          var props=an.property("ADBE Text Animator Properties");
          for (var p=1;p<=props.numProperties;p++){
            var pp=props.property(p);
            try{
              var isDefault = false;
              var mn = pp.matchName;
              if (mn==="ADBE Text Position 3D"){ var v=pp.value; if (v[0]===0&&v[1]===0&&(v.length<3||v[2]===0)) isDefault=true; }
              else if (mn==="ADBE Text Opacity"){ if (pp.value===100) isDefault=true; }
              else if (mn==="ADBE Text Fill Color"){ if (pp.numKeys===0 && pp.value[0]===1&&pp.value[1]===0&&pp.value[2]===0) isDefault=true; }
              else if (mn==="ADBE Text Fill Brightness"){ if (pp.value===0) isDefault=true; }
              else isDefault = true;
              if (!isDefault){
                var pr={m:mn, v:pp.value, k:pp.numKeys, kv:[]};
                for(var k4=1;k4<=Math.min(pp.numKeys,4);k4++)pr.kv.push([pp.keyTime(k4),pp.keyValue(k4)]);
                arec.props.push(pr);
              }
            }catch(eP){}
          }
          rec.animators.push(arec);
        }
        out.layers.push(rec);
      }
    }
  } catch(eT){out.error=String(eT);}
  app.endSuppressDialogs(false);
  var f=new File("/Users/thomascortebeeck/wolf-oil/01_work/c4_probe.json");
  f.encoding="UTF-8";f.open("w");f.write(J(out));f.close();
})();
