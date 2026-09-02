# The 16 Aug wave: new copy in, everything re-derived from it, every Champion
# video judged against a current master with zones that know six languages.
#
# WHY THIS RESTARTS THE ORDER.  The decks Thomas linked today differ from the
# ingested ones in every language -- 100 cells: NL 65, RU 15, DE/ES/FR/IT 5
# each, touching all six product sheets.  Some are Julissa's corrections
# arriving in translation ("DTFR (" -> "DTFR,"), the NL block looks like Toni
# fixing the bad headline splits the tracker has been flagging.
#
# That makes a re-apply unavoidable, and a re-apply REGENERATES
# ae-work/<project>_<LANG>.aep from the master, discarding every outline-heading
# rebuild.  So the rebuilds have to come after it, not before -- which is why
# the two renders running at 09:45 were stopped rather than finished: they were
# producing files from copy that is now superseded, and their rebuilds were
# about to be thrown away regardless.
#
# THE ORDER, and what each step is answering:
#   1  ingest the new decks
#   2  import + apply, all six Champion projects
#   3  diff the apply inputs -> the exact comps whose bound text changed
#      (neither "re-render the deck", which is 24 h, nor a typed list, which
#       misses what the importer re-matched)
#   4  rebuild the outlined headings, every project x every language
#   5  open the paint gate only where the rebuild's REBUILT| lines say so
#   6  render: changed comps + rebuilt comps + the 12 still missing
#   7  swap in the post-correction EN masters (38 changed, all UHPD/Pro Racing)
#   8  re-measure zones per language and union them
#   9  qc_batch --recheck, so no verdict from the old zones survives
$ErrorActionPreference = 'Continue'
$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Set-Location $base
$AE = 'C:\Program Files\Adobe\Adobe After Effects 2026\Support Files\AfterFX.exe'
$env:PYTHONIOENCODING    = 'utf-8'
$env:AE_CACHE_GB_PER_MPX = '3.50'
$langs = @('NL','FR','ES','IT','DE','RU')
$L = $langs -join ','
$projects = @('CH_e_pulse','CH_Product_Pro_Racing','CH_Product_Coolant_Gear',
              'CH_Product_Engine_oil_HD','CH_Product_OEM_Specific')

$dir = "$base\run-logs\wave16_" + (Get-Date -Format 'yyyyMMdd_HHmmss')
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
function Gap {
  $g = & python scripts\ch_gap.py 2>&1
  $l = ($g | Select-String -Pattern '^TOTAL').Line
  if ($l) { $l } else { 'ch_gap produced no TOTAL' }
}

Say "=== wave_16aug starting ==="
Say (Gap)
WaitForAe 'any leftover AE'

# ---- 1: ingest the new decks -------------------------------------------
Say "=== 1: ingest the 16 Aug decks ==="
$tr = "$base\client\CH_product_display\translations"
$keep = "$base\client\CH_product_display\translations_pre_16aug"
if (-not (Test-Path $keep)) {
  Copy-Item $tr $keep -Recurse -Force
  Say "previous decks kept at translations_pre_16aug"
}
Copy-Item "$base\client\_dropbox_16aug\incoming_16aug\*.xlsx" $tr -Force
Say "copied $(@(Get-ChildItem "$base\client\_dropbox_16aug\incoming_16aug\*.xlsx").Count) deck(s) into place"

# ---- 2: import + apply --------------------------------------------------
Say "=== 2: import + apply ==="
$oldapply = "$dir\apply_before"
Copy-Item "$base\ae-work\apply" $oldapply -Recurse -Force
Say "previous apply inputs snapshotted"

python -u scripts\import_client_copy.py *> "$dir\import.log"
Say "import exit=$LASTEXITCODE"
foreach ($line in (Get-Content "$dir\import.log" | Select-String -Pattern 'unmatched|no .* deck|product names:' |
                   Select-Object -First 8)) { Say ("    " + $line.Line.Trim()) }

python -u scripts\apply_all.py --projects ($projects -join ',') --langs $L --force *> "$dir\apply.log"
Say "apply exit=$LASTEXITCODE"
foreach ($line in (Get-Content "$dir\apply.log" | Select-String -Pattern '^totals:|PROBLEM' |
                   Select-Object -First 4)) { Say ("    " + $line.Line.Trim()) }
WaitForAe 'the apply'

# ---- 3: what actually changed ------------------------------------------
Say "=== 3: apply-input diff ==="
python scripts\diff_apply_inputs.py $oldapply --regex *> "$dir\changed.txt"
foreach ($line in (Get-Content "$dir\changed.txt" | Select-String -Pattern 'by language:|comp\(s\) changed across')) {
  Say ("    " + $line.Line.Trim())
}

# ---- 4: rebuild the outlined headings ----------------------------------
Say "=== 4: outline rebuild, $($projects.Count) projects x 6 languages ==="
$backup = "$base\ae-work\_pre_rebuild_w16_" + (Get-Date -Format 'yyyyMMdd_HHmmss')
New-Item -ItemType Directory -Force -Path $backup | Out-Null
foreach ($proj in $projects) {
  foreach ($l in $langs) {
    WaitForAe "AE before $proj $l"
    $aep = "$base\ae-work\${proj}_${l}.aep"
    $out = "$base\ae-work\${proj}_${l}__rebuild.aep"
    if (-not (Test-Path $aep)) { Say "$proj $l : NO APPLY PROJECT"; continue }
    Remove-Item $out -ErrorAction SilentlyContinue
    $env:AE_REBUILD_PROJECT = $aep
    $env:AE_REBUILD_REPORT  = "$dir\rebuild_${proj}_${l}.txt"
    $env:AE_REBUILD_LANG    = $l
    $p = Start-Process -FilePath $AE -ArgumentList '-r', "$base\scripts\ae_rebuild_outline_headings.jsx" -PassThru
    if (-not $p.WaitForExit(1800000)) {
      Say "$proj $l : rebuild TIMED OUT -- killing AE"
      Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
      Start-Sleep -Seconds 20
    }
    WaitForAe "$proj $l rebuild"
    if (Test-Path $out) {
      $sz = (Get-Item $out).Length
      if ($sz -lt 100000) { Say "$proj $l : __rebuild.aep only $sz bytes -- NOT swapping" }
      else { Copy-Item $aep "$backup\${proj}_${l}.aep" -Force; Move-Item $out $aep -Force }
    }
    $sum = Select-String -Path "$dir\rebuild_${proj}_${l}.txt" -Pattern '^SUMMARY' -ErrorAction SilentlyContinue
    Say ("$proj $l : " + $(if ($sum) { $sum[0].Line.Trim() } else { 'no report' }))
  }
}

# ---- 5: open the gate on the rebuild's own evidence --------------------
Say "=== 5: paint gate ==="
python scripts\clear_rebuilt_paintfails.py $dir --apply *> "$dir\gateclear.log"
foreach ($line in (Get-Content "$dir\gateclear.log" | Select-String -Pattern 'total:')) {
  Say ("    " + $line.Line.Trim())
}

# ---- 6: render ----------------------------------------------------------
Say "=== 6: render ==="
foreach ($proj in $projects) {
  # union of: comps whose copy changed, comps the rebuild repaired, and
  # anything still missing from disk.  build_render_scope.py writes the regex.
  $inc = & python scripts\build_render_scope.py $dir $proj 2>$null
  if ($LASTEXITCODE -ne 0 -or -not $inc) { Say "6: $proj -- nothing to render"; continue }
  WaitForAe "$proj render"
  $jobs = "$dir\jobs_$proj.json"
  python scripts\make_jobs.py --projects $proj --langs $L --include $inc `
    --renderable --out $jobs *> "$dir\${proj}_jobs.log"
  python scripts\drop_paintfail_jobs.py $jobs *>> "$dir\${proj}_jobs.log"
  $n = 0
  if (Test-Path $jobs) { $n = @((Get-Content $jobs -Raw | ConvertFrom-Json).jobs).Count }
  Say "6: $proj -- $n job(s) after the gate"
  if ($n -gt 0) {
    for ($try = 1; $try -le 3; $try++) {
      python -u scripts\run_batch.py --jobs $jobs --skip-apply --resume *>> "$dir\${proj}_render.log"
      Say "6: $proj render pass $try exit=$LASTEXITCODE"
      if ($LASTEXITCODE -eq 0) { break }
      Start-Sleep -Seconds 30
    }
  }
  WaitForAe "$proj render"
  Say (Gap)
}

# ---- 7: post-correction EN masters -------------------------------------
Say "=== 7: EN masters ==="
python scripts\swap_en_masters.py --apply *> "$dir\masters.log"
foreach ($line in (Get-Content "$dir\masters.log" | Select-String -Pattern '^old set|^replaced|^identical')) {
  Say ("    " + $line.Line.Trim())
}

# ---- 8: zones, measured in every language ------------------------------
Say "=== 8: zones ==="
python scripts\make_zone_configs.py *> "$dir\zonecfg.log"
foreach ($c in (Get-ChildItem "$base\run-logs\_zone_cfgs\*.txt" | Sort-Object Name)) {
  $stem = $c.BaseName
  $l = $stem.Substring($stem.Length - 2)
  if ($langs -notcontains $l) { continue }
  $out = "$base\run-logs\_zones_by_lang\$l"
  New-Item -ItemType Directory -Force -Path $out | Out-Null
  WaitForAe "AE before $stem"
  $env:AE_QC_CONFIG = $c.FullName
  $env:AE_QC_OUTDIR = $out
  $t0 = Get-Date
  $p = Start-Process -FilePath $AE -ArgumentList '-m','-noui','-r',"$base\scripts\ae_qc_zones.jsx" -PassThru
  if (-not $p.WaitForExit(1800000)) {
    Say "$stem TIMED OUT -- killing AE"
    Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 20
  }
  WaitForAe $stem
  Say ("{0,-34} {1,4:n0}s  {2} file(s)" -f $stem, ((Get-Date) - $t0).TotalSeconds,
       @(Get-ChildItem $out -Filter '*.json' -ErrorAction SilentlyContinue).Count)
}
python scripts\union_zones.py --apply *> "$dir\union.log"
foreach ($line in (Get-Content "$dir\union.log" | Select-String -Pattern 'gained zones|newly created')) {
  Say ("    " + $line.Line.Trim())
}

# ---- 9: re-judge --------------------------------------------------------
Say "=== 9: QC --recheck ==="
python -u scripts\qc_batch.py --recheck *> "$dir\qc.log"
Say "qc exit=$LASTEXITCODE"
python scripts\qc_summary.py *> "$dir\verdicts.txt"
foreach ($line in (Get-Content "$dir\verdicts.txt")) { Say ("    " + $line) }
Say "=== wave_16aug done ==="
Say (Gap)
