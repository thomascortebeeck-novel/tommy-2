# Push the corrected renders to frame.io, superseding the old ones.
#
# Thomas authorised --replace explicitly on 15 Aug.  It uploads the new file
# FIRST and only then deletes the one it supersedes, so a failed upload deletes
# nothing -- that ordering is the whole reason the flag is safe to use.
#
# Without it nothing moves: 511 files are already on frame.io under the same
# names, so the uploader counts them delivered and skips them.  Those remote
# copies are the pre-fix renders, i.e. the ones carrying the defects Wolf
# reported.
#
# The completeness gate stays ON (no --allow-partial): a product whose deck is
# incomplete for a language is still held back, per Wolf R9.4.
$ErrorActionPreference = 'Continue'
$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Set-Location $base
$env:PYTHONIOENCODING = 'utf-8'
$log = "$base\run-logs\frameio_replace.log"
"[{0}] starting --replace upload" -f (Get-Date -Format 'MM-dd HH:mm:ss') |
  Out-File -FilePath $log -Encoding utf8 -Append
python scripts\frameio_upload.py --replace *>> $log
"[{0}] upload exit={1}" -f (Get-Date -Format 'MM-dd HH:mm:ss'), $LASTEXITCODE |
  Out-File -FilePath $log -Encoding utf8 -Append
