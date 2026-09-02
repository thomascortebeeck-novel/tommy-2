(function(){
 var log=[]; var dir="C:/Users/ThomasCortebeeck/wolf-video/01_work/qc/IT_frames";
 function comp(sub){for(var i=1;i<=app.project.numItems;i++){var it=app.project.item(i);
   if(it instanceof CompItem && it.name.indexOf(sub)>=0) return it;} return null;}
 var c=comp("CAT+DATA_TecDoc_3");
 log.push("aeVersion="+app.version);
 var t=152/c.frameRate;
 function tryIt(label, fn){ try{ var r=fn(); log.push(label+" -> ok, returned="+r);}catch(e){ log.push(label+" -> "+e.toString()); } }
 tryIt("A time,File", function(){ return c.saveFrameToPng(t, new File(dir+"/A.png")); });
 tryIt("B time,string", function(){ return c.saveFrameToPng(t, dir+"/B.png"); });
 tryIt("C File,time", function(){ return c.saveFrameToPng(new File(dir+"/C.png"), t); });
 var names=[]; for(var k in c) { } // no-op
 log.push("A exists="+(new File(dir+"/A.png")).exists+" B="+(new File(dir+"/B.png")).exists+" C="+(new File(dir+"/C.png")).exists);
 try{var o=new File("C:/Users/ThomasCortebeeck/wolf-video/01_work/_pngtest2_out.txt");o.encoding="UTF-8";o.open("w");o.write(log.join("\n"));o.close();}catch(e2){}
})();
