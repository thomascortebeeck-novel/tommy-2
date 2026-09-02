(function(){
 var log=[];
 try{
  var dir="C:/Users/ThomasCortebeeck/wolf-video/01_work/qc/IT_frames";
  var d=new Folder(dir); if(!d.exists) log.push("created="+d.create()); else log.push("folder exists");
  log.push("writable-test="+ (function(){try{var t=new File(dir+"/_t.txt");t.open("w");t.write("x");t.close();var e=t.exists;t.remove();return e;}catch(e){return "ERR "+e;}})());
  var c=null;
  for(var i=1;i<=app.project.numItems;i++){var it=app.project.item(i);
    if(it instanceof CompItem && it.name.indexOf("CAT+DATA_TecDoc_3")>=0){c=it;break;}}
  log.push("comp="+(c?c.name+" "+c.width+"x"+c.height+" fps"+c.frameRate:"NULL"));
  log.push("hasMethod="+(c && typeof c.saveFrameToPng));
  if(c){
    var f=new File(dir+"/_probe_TecDoc_3_f152.png");
    var r=c.saveFrameToPng(152/c.frameRate, f);
    log.push("returned="+r+" exists="+f.exists+" path="+f.fsName+" len="+(f.exists?f.length:-1));
  }
 }catch(e){ log.push("ERROR "+e.toString()+" line "+e.line); }
 try{var o=new File("C:/Users/ThomasCortebeeck/wolf-video/01_work/_pngtest_out.txt");o.encoding="UTF-8";o.open("w");o.write(log.join("\n"));o.close();}catch(e2){}
})();
