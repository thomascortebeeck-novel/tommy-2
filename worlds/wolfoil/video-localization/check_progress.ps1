# Wolf video localization - render progress (round 5, 12 Aug evening)
# Usage:  powershell -ExecutionPolicy Bypass -File check_progress.ps1
$base = "C:\Users\ThomasCortebeeck\wolfoil\video-localization"
Set-Location $base
$since = Get-Date "16:40"   # round-5 renders start after this

"=== 1) The 3 check videos (NEW = round-5 output) ==="
$files = "output\batch\NL\EN_CH_COOLANT_8_NL.mp4",
         "output\batch\DE\EN_CH_E-PULSE LC COOLANT_13_DE.mp4",
         "output\batch\RU\EN_CH_E-PULSE LC COOLANT_0_RU.mp4"
$new = 0
foreach ($f in $files) {
    $fi = Get-Item $f -ErrorAction SilentlyContinue
    if (-not $fi) { "WAITING            $f" }
    elseif ($fi.LastWriteTime -gt $since) { $new++; "NEW  $($fi.LastWriteTime.ToString('HH:mm'))  $f" }
    else { "OLD  $($fi.LastWriteTime.ToString('HH:mm'))  $f" }
}
"$new of 3 re-rendered with round-5 logic"

""
"=== 2) E-PULSE batch (102 videos total before gate holds) ==="
$ep = Get-ChildItem "output\batch\*\EN_CH_E-PULSE*.mp4" -ErrorAction SilentlyContinue |
      Where-Object { $_.LastWriteTime -gt $since }
"$($ep.Count) rendered so far - newest first:"
$ep | Sort-Object LastWriteTime -Descending | Select-Object -First 12 | ForEach-Object {
    "{0:HH:mm}  {1}" -f $_.LastWriteTime, $_.FullName.Substring($base.Length + 1)
}
if (Test-Path "delivery\_reports\gate_epulse.txt") {
    ""
    "--- gate holds (comp-level) ---"
    Get-Content "delivery\_reports\gate_epulse.txt" -TotalCount 3
}

""
"=== 3) Remaining Champion batch ==="
$rest = Get-ChildItem "output\batch\*\*.mp4" -ErrorAction SilentlyContinue |
        Where-Object { $_.LastWriteTime -gt $since -and $_.Name -notlike "*E-PULSE*" }
"$($rest.Count) rendered so far - newest first:"
$rest | Sort-Object LastWriteTime -Descending | Select-Object -First 8 | ForEach-Object {
    "{0:HH:mm}  {1}" -f $_.LastWriteTime, $_.FullName.Substring($base.Length + 1)
}
if (Test-Path "delivery\_reports\gate_ch_rest.txt") {
    ""
    "--- gate holds (comp-level) ---"
    Get-Content "delivery\_reports\gate_ch_rest.txt" -TotalCount 3
}

""
"=== 4) QC vs EN masters (wall 3 - only PASS may enter delivery/) ==="
$qc = "delivery\_reports\qc_en_diff.csv"
if (Test-Path $qc) {
    $rows = Import-Csv $qc
    $rows | Group-Object verdict | Sort-Object Count -Descending | ForEach-Object {
        "{0,5}  {1}" -f $_.Count, $_.Name
    }
    $flag = $rows | Where-Object { $_.verdict -ne "PASS" }
    if ($flag) {
        "--- flagged (first 8, frame pairs in delivery\_reports\review) ---"
        $flag | Select-Object -First 8 | ForEach-Object {
            "{0,-4} {1,-12} {2}" -f $_.lang, $_.verdict, $_.comp
        }
    }
} else { "no QC sweep yet" }
