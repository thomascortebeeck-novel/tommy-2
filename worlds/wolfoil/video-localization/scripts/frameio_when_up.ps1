# Push to frame.io as soon as their API comes back.
#
# 15 Aug 12:30: api.frame.io/v4/accounts returns 503 to an unauthenticated
# curl as well as to our token, so this is their outage, not our credentials.
#
# Two stages on purpose.  The dry run goes first and is logged, so there is a
# record of exactly what was about to be published before anything was.  The
# real upload only follows a dry run that exited clean.
#
# NO --replace.  That flag deletes the superseded file from the client's
# frame.io after uploading its replacement, and deleting assets the client can
# already see is not mine to decide unattended.  Same-name handling without it
# is whatever the tool does by default, which is reversible.
#
# The completeness gate is the tool's own default: a product whose deck is
# incomplete for a language is held back (Wolf R9.4 -- a half-delivered
# product is the thing the client asked us to stop doing).  So this publishes
# COOLANT, PRO MTF and E-PULSE, and holds HYDRO HD and OEM SPECIFIC until
# their last jobs land.
$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Set-Location $base
$env:PYTHONIOENCODING = 'utf-8'
$log = "$base\run-logs\frameio_push.log"

function Note($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'MM-dd HH:mm:ss'), $m
  Add-Content -Path $log -Value $line -Encoding utf8
}

Note "waiting for frame.io to return"
$ok = $false
for ($i = 1; $i -le 240; $i++) {          # up to ~8 h at 2 min
  try {
    $r = Invoke-WebRequest -Uri 'https://api.frame.io/v4/accounts' -Method GET `
           -TimeoutSec 20 -SkipHttpErrorCheck
    if ($r.StatusCode -ne 503 -and $r.StatusCode -ne 502 -and $r.StatusCode -ne 504) {
      Note "api responding ($($r.StatusCode)) after $i check(s)"; $ok = $true; break
    }
  } catch { }
  Start-Sleep -Seconds 120
}
if (-not $ok) { Note "gave up: frame.io still down after ~8 h"; exit 1 }

Note "=== dry run ==="
python scripts\frameio_upload.py --dry-run *>> $log
if ($LASTEXITCODE -ne 0) { Note "dry run failed (exit $LASTEXITCODE) -- NOT uploading"; exit 1 }

Note "=== upload (complete decks only, no replace) ==="
python scripts\frameio_upload.py *>> $log
Note "upload exit=$LASTEXITCODE"
