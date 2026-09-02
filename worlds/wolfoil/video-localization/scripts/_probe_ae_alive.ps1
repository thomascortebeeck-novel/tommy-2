# Is the apply working or sitting on something?  CPU is the wrong instrument on
# its own -- an AE apply is not CPU-bound -- so sample it twice AND watch for a
# file changing underneath it.
$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
$p = Get-Process AfterFX -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $p) { 'no AfterFX'; exit }
$c0 = $p.CPU
$newest0 = (Get-ChildItem "$base\ae-work\apply" -File | Sort-Object LastWriteTime -Descending |
            Select-Object -First 1)
"t0  cpu={0:n0}s  newest={1} @ {2}" -f $c0, $newest0.Name, $newest0.LastWriteTime.ToString('HH:mm:ss')
Start-Sleep -Seconds 90
$p.Refresh()
$newest1 = (Get-ChildItem "$base\ae-work\apply" -File | Sort-Object LastWriteTime -Descending |
            Select-Object -First 1)
"t1  cpu={0:n0}s  newest={1} @ {2}" -f $p.CPU, $newest1.Name, $newest1.LastWriteTime.ToString('HH:mm:ss')
"     cpu used in 90s: {0:n0}s" -f ($p.CPU - $c0)
$age = [int]((Get-Date) - $newest1.LastWriteTime).TotalMinutes
"     newest apply artefact is $age min old"
