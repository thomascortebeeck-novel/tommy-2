# Re-read the two decks whose masters were swapped for Julissa's 14 Aug
# corrections, then apply and render them.
#
# ae_inventory_config.txt already points CH_Product_Pro_Racing and
# CH_Product_Engine_oil_HD at packages/Motion/Assets/_refetch-proracing-12aug/,
# and those two files were replaced in place on 14 Aug (hash-verified against
# the corrections package).  So the config needs no edit -- AE simply has to
# read them again.  A cut-down config is used so this does not re-walk the
# other six projects, which have not changed.
#
# The old inventory is kept, not overwritten in place: if the corrected walk
# produces something unexpected the previous JSON is one copy away.
#
# GATED.  UHPD carries a known BLOCKING defect from this morning's apply --
# "page 0 list_UHPD" renders past the comp frame edge, R9.3, the rule Wolf
# stated as "should never be the case".  If it survives the corrected artwork
# this script must NOT render it.
$ErrorActionPreference = 'Continue'
$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Set-Location $base
$env:AE_CACHE_GB_PER_MPX = '3.50'
$env:PYTHONIOENCODING    = 'utf-8'
$AE  = 'C:\Program Files\Adobe\Adobe After Effects 2026\Support Files\AfterFX.exe'
$log = "$base\run-logs\reinventory.log"
function Note($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'MM-dd HH:mm:ss'), $m
  $line; Add-Content -Path $log -Value $line -Encoding utf8
}

# Never while another AE is live.
while (@(Get-Process AfterFX -ErrorAction SilentlyContinue).Count -gt 0) { Start-Sleep -Seconds 60 }

# --- keep the pre-correction inventory -------------------------------------
$stamp = Get-Date -Format 'yyyyMMdd_HHmmss'
New-Item -ItemType Directory -Force -Path "$base\inventory\_pre14aug_$stamp" | Out-Null
foreach ($p in 'CH_Product_Pro_Racing','CH_Product_Engine_oil_HD') {
  Copy-Item "$base\inventory\$p.json" "$base\inventory\_pre14aug_$stamp\$p.json" -Force -ErrorAction SilentlyContinue
}
Note "old inventory kept in inventory\_pre14aug_$stamp"

# --- inventory just the two corrected decks --------------------------------
$cfg = "$base\ae-work\_reinv_cfg.txt"
Get-Content "$base\scripts\ae_inventory_config.txt" |
  Where-Object { $_ -match '^(CH_Product_Pro_Racing|CH_Product_Engine_oil_HD)\|' } |
  Set-Content -Path $cfg -Encoding utf8
Note ("config lines: " + (Get-Content $cfg).Count)

$env:AE_INVENTORY_CONFIG = $cfg
Note "=== AE re-inventory ==="
& $AE -m -noui -r "$base\scripts\ae_inventory.jsx" 2>&1 | Out-File "$base\run-logs\reinventory_ae.log" -Encoding utf8
Note "AE exit=$LASTEXITCODE"
foreach ($p in 'CH_Product_Pro_Racing','CH_Product_Engine_oil_HD') {
  $f = Get-Item "$base\inventory\$p.json" -ErrorAction SilentlyContinue
  if ($f) { Note ("{0}: {1:n0} bytes, written {2:HH:mm:ss}" -f $p, $f.Length, $f.LastWriteTime) }
  else    { Note "${p}: NO INVENTORY WRITTEN" }
}
Note "re-inventory done -- apply is the next step, run it once the diff is reviewed"
