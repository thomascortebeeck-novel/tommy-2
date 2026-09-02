# One command, one truth: where the 882 Champion videos stand right now.
#
# COUNT AGAINST THE TRACKER, NEVER A GLOB.  CH_VIDEO_TRACKER.csv names the 147
# deliverable EN comps; x 6 languages = 882.  Counting output/batch/*.mp4 gives
# 921 -- it sweeps in Wolf files and _title sub-comps nobody delivers -- and two
# metrics one apart are worse than no metric at all.  ch_gap.py is the counter.
#
# "Rendered" and "PASS" are DIFFERENT NUMBERS and both are shown.  A rendered
# file only means a file exists; the QC verdict is what decides whether it can
# ship.  On 16 Aug that was 872 rendered against 38 PASS.
$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Set-Location $base
$env:PYTHONIOENCODING = 'utf-8'

"=== FILES ON DISK vs THE 882 ==="
$gap = & python scripts\ch_gap.py 2>&1
$gap | Select-String -Pattern '^(CH_|TOTAL)' | ForEach-Object { "  " + $_.Line }

"`n=== QC VERDICTS (what would actually ship) ==="
& python scripts\qc_summary.py 2>&1 |
  Select-String -Pattern '^(CHAMPION|  [A-Z-]+ +[0-9]|[0-9]+ of )' |
  ForEach-Object { "  " + $_.Line }

"`n=== RENDER IN FLIGHT ==="
# Progress comes from run_batch's own manifest, which records one entry per
# finished job.  Counting mp4s on disk cannot show progress here: every file
# already exists and is being OVERWRITTEN with a version whose text fits.
$dirs = Get-ChildItem "$base\run-logs" -Directory -Filter 'wave*_2*' |
        Sort-Object LastWriteTime -Descending | Select-Object -First 2
foreach ($d in $dirs) {
  $jobs = @(Get-ChildItem $d.FullName -Filter 'jobs_*.json' -ErrorAction SilentlyContinue |
            Where-Object { $_.Name -notlike '*_manifest.json' })
  if (-not $jobs) { continue }
  "  {0}" -f $d.Name
  foreach ($j in $jobs) {
    $total = 0; $done = 0; $langs = ''
    try {
      $doc = Get-Content $j.FullName -Raw | ConvertFrom-Json
      $total = @($doc.jobs).Count
      $langs = (@($doc.jobs | ForEach-Object { $_.lang } | Sort-Object -Unique)) -join ','
    } catch {}
    $mf = $j.FullName -replace '\.json$', '_manifest.json'
    if (Test-Path $mf) {
      try {
        $m = Get-Content $mf -Raw | ConvertFrom-Json
        $done = @($m.PSObject.Properties | Where-Object { $_.Value.state -eq 'done' }).Count
      } catch {}
    }
    $pct = if ($total) { [int](100 * $done / $total) } else { 0 }
    "     {0,-34} {1,4}/{2,-4} {3,3}%  [{4}]" -f `
      ($j.BaseName -replace '^jobs_', ''), $done, $total, $pct, $langs
  }
}

"`n=== STAGE LOG (newest wave) ==="
$sum = Get-ChildItem "$base\run-logs\wave*_2*\SUMMARY.txt" -ErrorAction SilentlyContinue |
       Sort-Object LastWriteTime -Descending | Select-Object -First 1
if ($sum) { Get-Content $sum.FullName -Tail 10 | ForEach-Object { "  " + $_ } }

"`n=== ALIVE? ==="
# run_batch spawns a fresh AE per job, so AfterFX is legitimately absent for a
# few seconds between jobs.  The DRIVER is what means work remains -- match it
# by command line, because a bare process count cannot tell a wave from a
# leftover helper.  Only python started in the last 6 h counts: several
# long-dead helpers from 14 Aug are still resident and would read as "work in
# progress" forever.
$drivers = @(Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" |
             Where-Object { $_.CommandLine -like '*wave_*.ps1*' -and $_.ProcessId -ne $PID })
foreach ($d in $drivers) {
  $which = if ($d.CommandLine -like '*wave_langs*') { 'wave_langs (NL,FR,ES,IT,DE)' }
           elseif ($d.CommandLine -like '*wave_fit*') { 'wave_fit (RU)' } else { 'wave' }
  "  driver {0,-30} pid {1}  since {2:HH:mm}" -f $which, $d.ProcessId, $d.CreationDate
}
if (-not $drivers) { "  NO WAVE DRIVER RUNNING -- nothing will progress on its own" }
$live = @(Get-Process python -ErrorAction SilentlyContinue |
          Where-Object { $_.StartTime -gt (Get-Date).AddHours(-6) })
"  python(recent): {0}   AfterFX: {1}   stale python from earlier runs: {2}" -f `
  $live.Count, `
  @(Get-Process AfterFX -ErrorAction SilentlyContinue).Count, `
  (@(Get-Process python -ErrorAction SilentlyContinue).Count - $live.Count)

"`n=== COPY WOLF STILL OWES US ==="
$rw = "$base\run-logs\copy_rewrite_list.csv"
if (Test-Path $rw) {
  $n = @(Import-Csv $rw).Count
  "  {0} line(s) cannot fit at any allowed size -- see copy_rewrite_list.xlsx" -f $n
}

"`n=== DISK ==="
"  {0} GB free" -f [math]::Round((Get-PSDrive C).Free / 1GB)
