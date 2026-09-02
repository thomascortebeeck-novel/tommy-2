(function () {
    var J = {
        "A": [["x", [1]],
              // @97 is a QUESTION to Julissa, not an instruction - dumped only
              ["y", [2]]]
    };
    var f = new File("C:/Users/ThomasCortebeeck/wolf-video/01_work/_syn2_out.txt");
    f.open("w"); f.write("ok len=" + J["A"].length); f.close();
})();
