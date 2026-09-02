# Stage every rendered Champion video into delivery/, which is what the
# frame.io uploader actually reads.
#
# WHY NOTHING UPLOADED.  frameio_upload.py takes its files from delivery/, not
# from output/batch/.  delivery/NL held 3 files while output/batch/NL held ~145,
# so the uploader saw 18 candidates -- all Wolf 360Tree -- and reported "511
# recorded as uploaded", which reads like success and moved nothing.  --replace
# was never the missing piece; make_delivery.py was.
#
# One manifest per render run, so all five runs of this wave are staged:
#   COOLANT 138, PRO MTF 60, E-PULSE 210, HYDRO HD 48, OEM SPECIFIC 126
$ErrorActionPreference = 'Continue'
$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Set-Location $base
$env:PYTHONIOENCODING = 'utf-8'
$log = "$base\run-logs\stage_delivery.log"
function Say($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m
  $line; Add-Content -Path $log -Value $line -Encoding utf8
}

$manifests = @(
  "$base\run-logs\jobs_coolant_only_manifest.json"
  "$base\run-logs\chqueue_20260814_185936\jobs_promtf_manifest.json"
  "$base\run-logs\chqueue_20260814_185936\jobs_epulse_manifest.json"
  "$base\run-logs\chqueue_20260814_185936\jobs_hydrohd_manifest.json"
  "$base\run-logs\chqueue2_20260815_104400\jobs_oemspec_manifest.json"
)

foreach ($m in $manifests) {
  if (-not (Test-Path $m)) { Say "MISSING $m"; continue }
  $name = Split-Path $m -Leaf
  python scripts\make_delivery.py --manifest $m *>> "$base\run-logs\stage_$name.log"
  Say "$name exit=$LASTEXITCODE"
}
foreach ($l in 'NL','FR','ES','IT','DE','RU') {
  $n = @(Get-ChildItem "$base\delivery\$l" -Recurse -Filter '*.mp4' -ErrorAction SilentlyContinue).Count
  Say "delivery/${l}: $n mp4"
}
