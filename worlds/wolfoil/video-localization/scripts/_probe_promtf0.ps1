# EN_CH_OEM SPECIFIC 80W90_0 is NOT in the tracker -- the client renamed that
# product to PRO MTF 80W90, and the only master carrying the old name sits in an
# Archive folder.  So the frame-edge breach measured on it is on an orphan
# render, not on a deliverable.  Check the comp that IS delivered.
$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Set-Location $base
$env:PYTHONIOENCODING = 'utf-8'
foreach ($l in 'EN', 'DE', 'RU', 'NL') {
  "--- $l"
  python scripts\frame_edge_check.py 'EN_CH_PRO MTF 80W90_0' $l 2>&1 |
    Select-String -Pattern 'rightmost|TOUCHES RIGHT' | ForEach-Object { "   " + $_.Line.Trim() }
}
