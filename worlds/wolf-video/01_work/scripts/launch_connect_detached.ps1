# Launch the CONNECT render chain detached from any Claude session.
# A bash child dies with the session that started it - that is how the
# 2026-08-25 00:20 run was lost mid-ES with 7 of 31 done.
$bash = "C:\Users\ThomasCortebeeck\AppData\Local\Programs\Git\bin\bash.exe"
if (-not (Test-Path $bash)) { $bash = "C:\Users\ThomasCortebeeck\AppData\Local\Programs\Git\usr\bin\bash.exe" }
$cmd = "bash /c/Users/ThomasCortebeeck/wolf-video/01_work/scripts/run_connect_all_0824.sh ES FR RU >> /c/Users/ThomasCortebeeck/wolf-video/01_work/connect_chain_0824.log 2>&1"
Start-Process -FilePath $bash -ArgumentList @("-lc", $cmd) -WindowStyle Hidden
"launched with $bash"
