# Apply and render the two decks carrying Julissa's 14 Aug corrections.
#
# The re-inventory at 16:33 confirmed the corrected artwork is in: UHPD_0 no
# longer says HYDRO HD, UHPD_6 says DTFR not DTFR (MB), the approval list has
# gained "... and more", and UHPD_7 no longer says C2/C3 EXTRA.
#
# GATED, and this one matters.  This morning's apply on the OLD artwork ended
# with "page 0 list_UHPD ... renders past the comp frame edge", BLOCKING under
# R9.3 -- the rule Wolf stated as "text off screen should never be the case".
# If that survives the corrected artwork, this script must not render UHPD.
# Pro Racing is judged on its own gate, so a UHPD block does not hold it up.
$ErrorActionPreference = 'Continue'
$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Set-Location $base
$env:AE_CACHE_GB_PER_MPX = '3.50'
$env:PYTHONIOENCODING    = 'utf-8'
$langs = 'NL,FR,ES,IT,DE,RU'
$dir   = "$base\run-logs\corrected_" + (Get-Date -Format 'yyyyMMdd_HHmmss')
New-Item -ItemType Directory -Force -Path $dir | Out-Null
function Say($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m
  $line; Add-Content -Path "$dir\SUMMARY.txt" -Value $line -Encoding utf8
}

while (@(Get-Process AfterFX -ErrorAction SilentlyContinue).Count -gt 0) { Start-Sleep -Seconds 60 }

$scopes = @(
  @{ tag='uhpd';      proj='CH_Product_Engine_oil_HD'; inc='EN_CH_OEM SPECIFIC 5W-30 UHPD' }
  @{ tag='proracing'; proj='CH_Product_Pro_Racing';    inc='EN_CH_PRO RACING' }
)

foreach ($s in $scopes) {
  $tag = $s.tag
  Say "=== $tag : apply ==="
  python scripts\apply_all.py --projects $s.proj --langs $langs --force `
    *> "$dir\${tag}_apply.log"
  Say "$tag apply exit=$LASTEXITCODE"

  $log   = "$dir\${tag}_apply.log"
  $block = @(Select-String -Path $log -Pattern 'BLOCKING|FRAMEWARN|paint-failed=[1-9]' -ErrorAction SilentlyContinue)
  $soft  = @(Select-String -Path $log -Pattern 'do not occupy the EN design' -ErrorAction SilentlyContinue)
  if ($soft.Count)  { Say "$tag SOFT: $($soft.Count) row-mismatch line(s) -- rendering anyway" }
  if ($block.Count) {
    Say "$tag BLOCKED: $($block.Count) blocking line(s) -- NOT rendering"
    foreach ($b in $block | Select-Object -First 3) { Say ("   " + $b.Line.Trim()) }
    continue
  }
  Say "$tag gate clear"

  $jobs = "$dir\jobs_$tag.json"
  python scripts\make_jobs.py --projects $s.proj --langs $langs `
    --include $s.inc --renderable --out $jobs *> "$dir\${tag}_jobs.log"
  python scripts\drop_paintfail_jobs.py $jobs *>> "$dir\${tag}_jobs.log"
  $n = 0
  if (Test-Path $jobs) { $n = (Get-Content $jobs -Raw | ConvertFrom-Json).Count }
  Say "=== $tag : render $n jobs ==="
  for ($try = 1; $try -le 3; $try++) {
    python -u scripts\run_batch.py --jobs $jobs --skip-apply --resume *>> "$dir\${tag}_render.log"
    Say "$tag render pass $try exit=$LASTEXITCODE"
    if ($LASTEXITCODE -eq 0) { break }
    Start-Sleep -Seconds 30
  }
  Say "$tag DONE"
}
Say "CORRECTED DECKS COMPLETE"
