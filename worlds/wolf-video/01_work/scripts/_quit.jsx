// Quit AE cleanly. A force-kill all but guarantees the "Crash Repair Options"
// modal on the next launch, and that modal has an EMPTY window title so every
// health check reads it as "no window" and concludes AE has wedged.
(function () {
    var f = new File("C:/Users/ThomasCortebeeck/wolf-video/01_work/_quit_out.txt");
    f.open("w"); f.write("quitting"); f.close();
    app.quit();
})();
