# Pull the post-correction EN export set (2.83 GB) that Thomas confirmed on
# 16 Aug, into a SEPARATE root so the current masters stay untouched until the
# two sets have been compared.
#
# Network work, no After Effects -- safe to run alongside the renders.
$ErrorActionPreference = 'Continue'
$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Set-Location $base
$env:PYTHONIOENCODING = 'utf-8'
$log = "$base\run-logs\en_masters_refetch.log"
"[{0}] fetch starting (2.83 GB)" -f (Get-Date -Format 'MM-dd HH:mm:ss') |
  Out-File -FilePath $log -Encoding utf8
python -u scripts\fetch_dropbox.py run-logs\en_masters_refetch.tsv `
  --root packages\EN-masters-16aug *>> $log
"[{0}] fetch exit={1}" -f (Get-Date -Format 'MM-dd HH:mm:ss'), $LASTEXITCODE |
  Out-File -FilePath $log -Encoding utf8 -Append
$n = @(Get-ChildItem "$base\packages\EN-masters-16aug" -Recurse -Filter '*.mp4' -ErrorAction SilentlyContinue).Count
"[{0}] {1} mp4 on disk" -f (Get-Date -Format 'MM-dd HH:mm:ss'), $n |
  Out-File -FilePath $log -Encoding utf8 -Append
