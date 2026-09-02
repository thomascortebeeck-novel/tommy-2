# Does re-enabling the fit search turn NEEDS-REVIEW into PASS?  Measure it.
#
# THE CONFLICT.  Rule R6 (make_apply.py:68) is Wolf's own instruction: for the
# first exports NOTHING is shrunk, because "a translation that does not fit is a
# copy question they will answer after seeing the output, not something we
# quietly scale away".  MIN_FIT_FACTOR = 1.00.
#
# The consequence, measured over 600 comp-languages: 367 of them (61%) render
# text wider than their own English master -- EN_CH_COOLANT_17 DE reaches
# x=1804 where the English stops at 1046.  qc_generic compares the render to the
# master OUTSIDE the text zones, so that width lands outside and the verdict is
# NEEDS-REVIEW.  Both rules are working as written; they just ask for opposite
# things, and PASS cannot be reached while both hold.
#
# So this is not a fix, it is EVIDENCE for a decision that belongs to Wolf.
# It re-applies ONE project-language with the fit search restored, renders two
# of the worst overruns, judges them, and puts the before/after side by side --
# then restores the original project so nothing in the delivery tree changes.
#
# 0.55 is not a guess: the approved pilot sat at 0.54, and the comment at
# make_apply.py:68 records the original search as 1.00 -> 0.40.
$ErrorActionPreference = 'Continue'
$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Set-Location $base
$env:PYTHONIOENCODING = 'utf-8'
$proj = 'CH_Product_Coolant_Gear'
$lang = 'DE'
$comps = @('EN_CH_COOLANT_17', 'EN_CH_COOLANT_21')

$dir = "$base\run-logs\fitexp_" + (Get-Date -Format 'yyyyMMdd_HHmmss')
New-Item -ItemType Directory -Force -Path $dir | Out-Null
function Say($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'MM-dd HH:mm:ss'), $m
  $line; Add-Content -Path "$dir\SUMMARY.txt" -Value $line -Encoding utf8
}
function WaitForAe($what) {
  $n = 0
  while (@(Get-Process AfterFX -ErrorAction SilentlyContinue).Count -gt 0) {
    Start-Sleep -Seconds 30; $n++
    if ($n % 40 -eq 0) { Say "still waiting on $what ($([int]($n/2)) min)" }
  }
}

Say "=== fit_experiment: waiting for the wave ==="
foreach ($p in @(Get-Process powershell -ErrorAction SilentlyContinue |
                 Where-Object { $_.Id -ne $PID -and $_.StartTime -gt (Get-Date '2026-08-16 09:40') -and
                                $_.StartTime -lt (Get-Date '2026-08-16 09:50') })) {
  Say "waiting for wave driver $($p.Id)"
  while (-not $p.HasExited) { Start-Sleep -Seconds 120; $p.Refresh() }
}
WaitForAe 'the wave'
Say "AE free"

# --- before: judge the current renders -----------------------------------
foreach ($c in $comps) {
  $before = & python scripts\qc_generic.py --ref (
      & python -c "import importlib.util,os,sys; s=importlib.util.spec_from_file_location('qb','scripts/qc_batch.py'); m=importlib.util.module_from_spec(s); s.loader.exec_module(m); print(m.find_master(m.master_index('packages/EN-masters'), sys.argv[1]))" $c
    ) --cand "$base\output\batch\$lang\${c}_$lang.mp4" --zones "$base\qc_zones\$c.json" --samples 6 2>&1
  $v = ($before | Select-String -Pattern '^RESULT:').Line
  Say "BEFORE  $c $lang  $v"
}

# --- re-apply that one project-language with the fit search on ------------
$aep = "$base\ae-work\${proj}_${lang}.aep"
Copy-Item $aep "$dir\${proj}_${lang}_ORIGINAL.aep" -Force
Say "original project saved to the run folder"

$env:AE_MIN_FIT = '0.55'
python -u scripts\apply_all.py --projects $proj --langs $lang --force *> "$dir\apply_fit.log"
Say "apply at AE_MIN_FIT=0.55 exit=$LASTEXITCODE"
foreach ($line in (Get-Content "$dir\apply_fit.log" | Select-String -Pattern '^totals:|shrunk')) {
  Say ("    " + $line.Line.Trim())
}
Remove-Item Env:\AE_MIN_FIT
WaitForAe 'the apply'

# --- render just the two comps, to a side folder so delivery is untouched --
$jobs = "$dir\jobs_fit.json"
$inc = '^(' + (($comps | ForEach-Object { [regex]::Escape($_) }) -join '|') + ')$'
python scripts\make_jobs.py --projects $proj --langs $lang --include $inc `
  --renderable --out $jobs *> "$dir\jobs.log"
$n = 0
if (Test-Path $jobs) { $n = @((Get-Content $jobs -Raw | ConvertFrom-Json).jobs).Count }
Say "rendering $n job(s) at the restored fit"
if ($n -gt 0) {
  python -u scripts\run_batch.py --jobs $jobs --skip-apply *> "$dir\render.log"
  Say "render exit=$LASTEXITCODE"
}
WaitForAe 'the render'

# --- after: judge again, and measure the width -----------------------------
foreach ($c in $comps) {
  $m = & python -c "import importlib.util,os,sys; s=importlib.util.spec_from_file_location('qb','scripts/qc_batch.py'); m=importlib.util.module_from_spec(s); s.loader.exec_module(m); print(m.find_master(m.master_index('packages/EN-masters'), sys.argv[1]))" $c
  $after = & python scripts\qc_generic.py --ref $m --cand "$base\output\batch\$lang\${c}_$lang.mp4" `
             --zones "$base\qc_zones\$c.json" --samples 6 2>&1
  $v = ($after | Select-String -Pattern '^RESULT:').Line
  Say "AFTER   $c $lang  $v"
  $e = & python scripts\frame_edge_check.py $c $lang 2>&1 | Select-String -Pattern 'rightmost'
  Say ("        " + $e.Line.Trim())
}

# --- put the project back --------------------------------------------------
# The experiment must not leave the delivery tree in a state nobody chose.
Copy-Item "$dir\${proj}_${lang}_ORIGINAL.aep" $aep -Force
Say "original project restored"
Say "NOTE: the two rendered mp4s in output/batch/$lang are at the EXPERIMENTAL"
Say "      fit and will be overwritten by the next normal render of this deck."
Say "=== fit_experiment done ==="
