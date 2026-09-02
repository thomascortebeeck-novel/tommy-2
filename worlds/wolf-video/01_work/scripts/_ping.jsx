// minimal liveness probe: does AfterFX.exe -r still reach this instance?
(function () {
    var f = new File("C:/Users/ThomasCortebeeck/wolf-video/01_work/_ping_out.txt");
    f.open("w");
    f.write("pong " + (app.project.file ? decodeURI(app.project.file.name) : "NO-PROJECT") +
            " items=" + app.project.numItems);
    f.close();
})();
