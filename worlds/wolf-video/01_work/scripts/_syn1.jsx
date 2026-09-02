(function () {
    var J = {
        "A": [["x", [1]],
              // a comment inside an array literal
              ["y", [2]]]
    };
    var f = new File("C:/Users/ThomasCortebeeck/wolf-video/01_work/_syn1_out.txt");
    f.open("w"); f.write("ok len=" + J["A"].length); f.close();
})();
