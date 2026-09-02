# Every remaining UNBLOCKED Champion product deck, folder by folder, none left
# out (Thomas, 14 Aug).  Runs detached; start it and walk away.
#
# SCOPING.  make_jobs --projects X takes every comp in the .aep -- guides,
# icons, buttons, sub-comps -- which on 14 Aug meant 288 jobs and 16 h against
# 138 and 7 h.  Deliverables are the EN_ comps and nothing else:
#
#     CH_e_pulse                 41 deliverable of 123 comps
#     CH_Product_Engine_oil_HD   19 of  68
#     CH_Product_OEM_Specific    21 of  92
#     CH_Product_Coolant_Gear    33 of 104
#
# So every scope below carries an --include.
#
# HELD BACK, deliberately, both waiting on Julissa's 14 Aug corrected source:
#   EN_CH_OEM SPECIFIC 5W-30 UHPD   (11 comps, inside Engine_oil_HD)
#   CH_Product_Pro_Racing           (40 comps)
# Rendering those from the 12 Aug artwork reproduces the exact defect she
# reported, so they run straight after the source swap instead.
#
# NOT HERE because they have no EN_ deliverable at all: CH_360Tree_Connect_
# pillar (111 comps) and CH_Product_Motion_graphics (265).  That is a finding,
# not an omission -- see the note to Thomas.
$ErrorActionPreference = 'Continue'
$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Set-Location $base
$env:AE_CACHE_GB_PER_MPX = '2.90'
$env:PYTHONIOENCODING    = 'utf-8'
$langs = 'NL,FR,ES,IT,DE,RU'
$stamp = Get-Date -Format 'yyyyMMdd_HHmmss'
$dir   = "$base\run-logs\chqueue_$stamp"
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$summary = "$dir\SUMMARY.txt"

function Say($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m
  $line; Add-Content -Path $summary -Value $line -Encoding utf8
}

# After Effects is SINGLE OCCUPANCY -- two instances corrupt each other's
# projects.  Never start while the COOLANT render still holds one.
while (@(Get-CimInstance Win32_Process |
         Where-Object { $_.CommandLine -like '*run_batch*' }).Count -gt 0) {
  Start-Sleep -Seconds 120
}
Say "AE free -- starting queue"

$scopes = @(
  @{ tag='promtf';  proj='CH_Product_Coolant_Gear';   inc='EN_CH_PRO MTF';                     apply=$false }
  @{ tag='epulse';  proj='CH_e_pulse';                inc='EN_CH_E-PULSE';                     apply=$true  }
  @{ tag='hydrohd'; proj='CH_Product_Engine_oil_HD';  inc='EN_CH_OEM SPECIFIC 5W-30 HYDRO HD'; apply=$true  }
  @{ tag='oemspec'; proj='CH_Product_OEM_Specific';   inc='EN_CH_OEM SPECIFIC';                apply=$true  }
)

foreach ($s in $scopes) {
  $tag = $s.tag

  # PRO MTF rides on the COOLANT apply -- apply_all works per PROJECT, and
  # CH_Product_Coolant_Gear was applied whole this afternoon.  Re-applying
  # would spend ~30 min of AE redoing finished work.
  if ($s.apply) {
    Say "=== $tag : apply ==="
    python scripts\apply_all.py --projects $s.proj --langs $langs --force `
      *> "$dir\${tag}_apply.log"
    Say "$tag apply exit=$LASTEXITCODE"
    $probs = @(Select-String -Path "$dir\${tag}_apply.log" -Pattern 'PROBLEM' -ErrorAction SilentlyContinue)
    if ($probs.Count) { Say "$tag PROBLEMS: $($probs.Count) -- see ${tag}_apply.log" }
  }

  $jobs = "$dir\jobs_$tag.json"
  python scripts\make_jobs.py --projects $s.proj --langs $langs `
    --include $s.inc --renderable --out $jobs *> "$dir\${tag}_jobs.log"
  python scripts\drop_paintfail_jobs.py $jobs *>> "$dir\${tag}_jobs.log"
  $n = 0
  if (Test-Path $jobs) { $n = (Get-Content $jobs -Raw | ConvertFrom-Json).Count }
  Say "=== $tag : render $n jobs ==="

  # Up to three passes.  --resume skips everything already done, so a render
  # killed mid-flight -- which is what Modern Standby did to COOLANT at 18:45
  # -- picks itself back up instead of waiting for a human.
  for ($try = 1; $try -le 3; $try++) {
    python -u scripts\run_batch.py --jobs $jobs --skip-apply --resume `
      *>> "$dir\${tag}_render.log"
    $left = @(Select-String -Path "$dir\${tag}_render.log" -Pattern 'job\(s\) to run' |
              Select-Object -Last 1)
    Say "$tag render pass $try exit=$LASTEXITCODE"
    if ($LASTEXITCODE -eq 0) { break }
    Start-Sleep -Seconds 30
  }
  Say "$tag DONE"
}
Say "QUEUE COMPLETE (UHPD + Pro_Racing still pending the source swap)"
