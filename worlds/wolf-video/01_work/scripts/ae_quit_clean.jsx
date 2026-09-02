(function () {
    try {
        var f = new File("C:/Users/ThomasCortebeeck/wolf-video/01_work/ae_quit_out.txt");
        f.open("w"); f.write("quitting"); f.close();
    } catch (e) {}
    app.exitAfterLaunchAndEval = true;
    app.quit();
})();
