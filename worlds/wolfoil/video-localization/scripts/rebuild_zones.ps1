# Re-derive the QC zones per LANGUAGE, then union them.
#
# WHY.  qc_generic asks whether the localized render matches the EN master
# everywhere OUTSIDE the text zones.  The zones were derived from the English
# project, so they describe where the ENGLISH text sits.  German and Russian
# copy is longer, wraps to another row, and lands outside -- and the gate reads
# its own translation as artwork damage.  That is why 353 of 508 rows say
# NEEDS-REVIEW and only 36 say PASS, with outside MEAN differences of 1-3 of
# 255 (the artwork is fine) against p99.9 of 255 (a text-shaped patch is not).
#
# MEASURED, NOT ASSUMED.  Growing every zone by 120 px flips
# EN_CH_E-PULSE LC COOLANT_0 DE from NEEDS-REVIEW to PASS -- about one and a
# half rows of body copy.  Growing by 24 px changes nothing, which is how the
# first explanation (text overhanging its box by a few pixels) was ruled out.
# Rather than guess a margin, each language's zones are measured from its own
# ae-work/<project>_<LANG>.aep and unioned with the English ones.
#
# Runs -noui: this script only reads layer rects, it never calls the
# Create-Masks-from-Text command that forces a UI session.
$ErrorActionPreference = 'Continue'
$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Set-Location $base
$AE = 'C:\Program Files\Adobe\Adobe After Effects 2026\Support Files\AfterFX.exe'
$env:PYTHONIOENCODING = 'utf-8'
$langs = @('NL','FR','ES','IT','DE','RU')
$dir = "$base\run-logs\zones_" + (Get-Date -Format 'yyyyMMdd_HHmmss')
New-Item -ItemType Directory -Force -Path $dir | Out-Null
function Say($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'MM-dd HH:mm:ss'), $m
  $line; Add-Content -Path "$dir\SUMMARY.txt" -Value $line -Encoding utf8
}
function WaitForAe($what) {
  $n = 0
  while (@(Get-Process AfterFX -ErrorAction SilentlyContinue).Count -gt 0) {
    Start-Sleep -Seconds 30; $n++
    if ($n % 30 -eq 0) { Say "still waiting on $what ($([int]($n/2)) min)" }
  }
}

Say "=== rebuild_zones starting ==="
# Both render drivers own AE until they finish.  Wait on the DRIVERS, not on
# AfterFX: run_batch spawns a fresh AE per job, so AfterFX is legitimately
# absent for seconds between jobs and a naive check would barge in mid-batch.
foreach ($p in @(Get-Process powershell -ErrorAction SilentlyContinue |
                 Where-Object { $_.Id -ne $PID -and $_.StartTime -gt (Get-Date '2026-08-16 08:45') })) {
  Say "waiting for driver pid $($p.Id) (started $($p.StartTime.ToString('HH:mm:ss')))"
  while (-not $p.HasExited) { Start-Sleep -Seconds 60; $p.Refresh() }
}
WaitForAe 'the renders'
Say "AE is free"

python scripts\make_zone_configs.py *> "$dir\configs.log"
Say "configs written"

$cfgs = Get-ChildItem "$base\run-logs\_zone_cfgs\*.txt" | Sort-Object Name
Say "$($cfgs.Count) config(s) to run"
foreach ($c in $cfgs) {
  $stem = $c.BaseName                      # <project>_<LANG>
  $lang = $stem.Substring($stem.Length - 2)
  if ($langs -notcontains $lang) { Say "skip $stem (not a language config)"; continue }
  $out = "$base\run-logs\_zones_by_lang\$lang"
  New-Item -ItemType Directory -Force -Path $out | Out-Null
  WaitForAe "AE before $stem"
  $env:AE_QC_CONFIG = $c.FullName
  $env:AE_QC_OUTDIR = $out
  $t0 = Get-Date
  $p = Start-Process -FilePath $AE -ArgumentList '-m','-noui','-r',"$base\scripts\ae_qc_zones.jsx" -PassThru
  if (-not $p.WaitForExit(1800000)) {
    Say "$stem TIMED OUT at 30 min -- killing AE"
    Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 20
  }
  WaitForAe "$stem to release AE"
  $n = @(Get-ChildItem $out -Filter '*.json' -ErrorAction SilentlyContinue).Count
  Say ("{0,-34} {1,4:n0}s  {2} zone file(s) now in {3}" -f `
       $stem, ((Get-Date) - $t0).TotalSeconds, $n, $lang)
}

Say "=== unioning ==="
python scripts\union_zones.py --apply *> "$dir\union.log"
foreach ($line in (Get-Content "$dir\union.log" | Select-String -Pattern 'gained zones|newly created')) {
  Say ("    " + $line.Line.Trim())
}

Say "=== re-judging every render against the new zones ==="
# --recheck, not incremental: every verdict in the ledger was reached with the
# old zones, so carrying any of them forward would mix two different tests.
python -u scripts\qc_batch.py --recheck *> "$dir\qc.log"
Say "qc exit=$LASTEXITCODE"
foreach ($line in (Get-Content "$dir\qc.log" | Select-String -Pattern 'qc_batch:')) {
  Say ("    " + $line.Line.Trim())
}
Say "=== rebuild_zones done ==="
