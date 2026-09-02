# Re-judge every Champion render against the EN masters.
#
# WHY NOW.  delivery/_reports/qc_en_diff.csv is the gate make_delivery.py reads,
# and it was last written 14 Aug 09:27 -- before the 15 and 16 Aug re-renders.
# It holds 508 rows for 864 videos, and only 36 say PASS, so 828 videos cannot
# reach delivery/ and therefore cannot reach frame.io.  Most of those verdicts
# are judgements on files that no longer exist in that form.
#
# QC needs no After Effects: it samples frames from the finished mp4s and
# compares them to packages/EN-masters. So it can run alongside the E-PULSE and
# Pro Racing renders without contending for the single AE session.
#
# Incremental by design -- the state file skips videos already judged PASS, so
# the 353 NEEDS-REVIEW rows and every unjudged render get looked at again while
# the 36 PASSes are left alone.
$ErrorActionPreference = 'Continue'
$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Set-Location $base
$env:PYTHONIOENCODING = 'utf-8'
$log = "$base\run-logs\qc_pass_" + (Get-Date -Format 'yyyyMMdd_HHmmss') + ".log"
"[{0}] QC pass starting" -f (Get-Date -Format 'MM-dd HH:mm:ss') |
  Out-File -FilePath $log -Encoding utf8
python -u scripts\qc_batch.py *>> $log
"[{0}] QC pass exit={1}" -f (Get-Date -Format 'MM-dd HH:mm:ss'), $LASTEXITCODE |
  Out-File -FilePath $log -Encoding utf8 -Append
