// ae_quit.jsx - close the project and quit AE CLEANLY.
// A force-kill all but guarantees the "Crash Repair Options" modal on the next
// launch, and that modal has an EMPTY window title, so every health check in
// this repo reads it as "no window" and concludes AE is wedged.
(function () {
    try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (e) {}
    try { app.quit(); } catch (e2) {}
})();
