# Install the project's fonts SYSTEM-WIDE.  Run once, as administrator.
#
# After Effects ignores per-user fonts and GDI AddFontResource alike, so a font
# is only usable headlessly once it is in C:\Windows\Fonts AND registered under
# HKLM.  Doing both is what this script is for.
#
#   Right-click > Run with PowerShell (as administrator), or:
#   powershell -ExecutionPolicy Bypass -File scripts\install_fonts.ps1
#
# Adds Noto Sans (rule R3 -- the Cyrillic face Wolf Oil chose on 2026-08-07).
# Geogrotesque and Titillium Web are already installed; re-running is harmless.

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$reg  = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts'

$id = [Security.Principal.WindowsIdentity]::GetCurrent()
if (-not (New-Object Security.Principal.WindowsPrincipal $id).IsInRole(
        [Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Write-Error "Must run as administrator - fonts go to C:\Windows\Fonts + HKLM."
}

$dirs = @('fonts\NotoSans', 'fonts\Geogrotesque', 'fonts\TitilliumWeb', 'fonts')
$installed = 0; $skipped = 0

foreach ($d in $dirs) {
    $path = Join-Path $root $d
    if (-not (Test-Path $path)) { continue }
    # -Include is silently ignored unless the path ends in a wildcard (or
    # -Recurse is used): `Get-ChildItem -Path <dir> -Include *.ttf` returns
    # NOTHING and reports no error, which is how this script once announced
    # "installed 0, already present 0" while sitting next to 8 font files.
    Get-ChildItem -Path (Join-Path $path '*') -Include *.ttf, *.otf -File |
            ForEach-Object {
        $dst = Join-Path $env:WINDIR "Fonts\$($_.Name)"
        if (Test-Path $dst) {
            $skipped++
        } else {
            Copy-Item $_.FullName $dst -Force
            # The registry value name is what the font picker shows; the type
            # suffix matters, and OpenType/TrueType differ.
            $suffix = if ($_.Extension -eq '.otf') { ' (OpenType)' }
                      else { ' (TrueType)' }
            $face = [IO.Path]::GetFileNameWithoutExtension($_.Name)
            New-ItemProperty -Path $reg -Name "$face$suffix" `
                             -Value $_.Name -PropertyType String -Force | Out-Null
            $installed++
            Write-Host "installed  $($_.Name)"
        }
    }
}

Write-Host ""
Write-Host "installed $installed, already present $skipped"

# Finding nothing is a failure, not a quiet success.  Say so loudly.
if (($installed + $skipped) -eq 0) {
    Write-Error ("Found no .ttf/.otf under $root\fonts - nothing was installed. " +
                 "Check the path; do not assume the fonts are in place.")
    exit 1
}

# Prove it rather than assert it: the whole point is that a missing font is
# invisible until something renders in Times New Roman.
$missing = @()
foreach ($f in (Get-ChildItem -Path (Join-Path $root 'fonts\NotoSans\*') `
                              -Include *.ttf -File -ErrorAction SilentlyContinue)) {
    if (-not (Test-Path (Join-Path $env:WINDIR "Fonts\$($f.Name)"))) {
        $missing += $f.Name
    }
}
if ($missing.Count) {
    Write-Error ("Not in C:\Windows\Fonts after install: " + ($missing -join ', '))
    exit 1
}
Write-Host "verified: all Noto Sans faces present in C:\Windows\Fonts"
Write-Host "Restart After Effects so it re-scans the font list, then re-run the"
Write-Host "RU apply and confirm the report says font-substituted=0."
