# The one comp measured at the frame edge, checked in every language against
# its own master.  It is the only claimed R9.3 breach so far and the 600-video
# sweep never reached it, so it gets verified on its own rather than inferred.
$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Set-Location $base
$env:PYTHONIOENCODING = 'utf-8'
foreach ($l in 'EN', 'NL', 'FR', 'ES', 'IT', 'DE', 'RU') {
  "--- $l"
  python scripts\frame_edge_check.py 'EN_CH_OEM SPECIFIC 80W90_0' $l 2>&1 |
    Select-String -Pattern 'rightmost|TOUCHES' | ForEach-Object { "   " + $_.Line.Trim() }
}
