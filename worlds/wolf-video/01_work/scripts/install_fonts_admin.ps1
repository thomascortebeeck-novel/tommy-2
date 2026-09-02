# Run AS ADMINISTRATOR (right-click > Run with PowerShell as admin), or:
#   powershell -NoProfile -Command "Start-Process powershell -Verb RunAs -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File','<repo>\01_work\scripts\install_fonts_admin.ps1'"
#
# Installs the fonts AE's font engine only picks up MACHINE-WIDE:
#   AndaleMo.TTF        - WL CONNECT JSON code panel
#   NotoSans statics    - required for ALL RU renders (Titillium has no Cyrillic)
#   Titillium OTFs      - the WL brand face. Light/Regular/Semibold were already
#                         present, but WL ENABLE also uses Titillium-BOLD
#                         (Technical Services_3), which was NOT installed, so AE
#                         silently substituted a SERIF face in the render. The
#                         "TitilliumWeb-*" faces Windows ships are a DIFFERENT
#                         family and do not satisfy PostScript name
#                         "Titillium-Bold".
#
# Idempotent: a font already present in C:\Windows\Fonts is skipped rather than
# re-copied. Re-copying throws "the requested operation cannot be performed on a
# file with a user-mapped section open" whenever the font engine has the file
# mapped - which is ALWAYS true for fonts Windows ships itself (NotoSans-Regular,
# -SemiBold, -SemiBoldItalic) or ones installed earlier in the same session.
# That error is harmless; it means the font is already there.
$repo = Split-Path (Split-Path $PSScriptRoot)
$reg  = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts'

$files = @()
$andale = Join-Path $repo 'fonts\andale\AndaleMo.TTF'
if (Test-Path $andale) { $files += Get-Item $andale }
$files += Get-ChildItem (Join-Path $repo 'fonts\NotoSans') -Filter 'NotoSans-*.ttf' -ErrorAction SilentlyContinue |
          Where-Object { $_.Name -notmatch 'VariableFont' }
$files += Get-ChildItem (Join-Path $repo 'fonts\titillium') -Filter 'Titillium-*.otf' -ErrorAction SilentlyContinue
# Open Sans = the Cyrillic face for every Wolf product & service (brand rule,
# Thomas 2026-08-20). Titillium has no Cyrillic; RU renders resolve through the
# fontMap in build_jobs.py to these faces.
$files += Get-ChildItem (Join-Path $repo 'fonts\OpenSans') -Filter 'OpenSans-*.ttf' -ErrorAction SilentlyContinue

$installed = 0; $already = 0; $failed = 0
foreach ($f in $files) {
    $dest = Join-Path $env:WINDIR "Fonts\$($f.Name)"
    # OpenType/CFF must register as "(OpenType)": a .otf registered as
    # "(TrueType)" is not resolved by the font engine.
    $kind = if ($f.Extension -ieq '.otf') { ' (OpenType)' } else { ' (TrueType)' }
    $name = [IO.Path]::GetFileNameWithoutExtension($f.Name) + $kind
    if (Test-Path $dest) {
        $already++
    } else {
        try {
            Copy-Item $f.FullName $dest -Force -ErrorAction Stop
            $installed++
        } catch {
            Write-Host "SKIP  $($f.Name) - in use or already present ($($_.Exception.Message.Split('.')[0]))"
            $failed++
            continue
        }
    }
    # register even for pre-existing files: AE resolves fonts via the registry
    New-ItemProperty -Path $reg -Name $name -Value $f.Name -PropertyType String -Force | Out-Null
}
Write-Host ""
Write-Host "installed: $installed   already present: $already   skipped: $failed"
Write-Host "All of them are now registered under HKLM Fonts."
Write-Host "RESTART After Effects - a running instance will not see new fonts."
