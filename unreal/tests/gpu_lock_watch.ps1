# Started hidden by gpu_run.sh, outside its process tree: when the run's shell dies (even by a hard kill),
# give the GPU lock back if it is still held by that run, and stop the processes it started.
param([int]$RunPid, [string]$LockFile, [string]$Name, [string]$Kill = "UnrealEditor", [string]$Keep = "")
try { Wait-Process -Id $RunPid -ErrorAction Stop } catch {}
$l = Get-Content -LiteralPath $LockFile -ErrorAction SilentlyContinue
if ($l -and ($l -like "$Name *")) {
    Remove-Item -LiteralPath $LockFile -Force
    $keepIds = $Keep.Split(",")
    Get-Process $Kill -ErrorAction SilentlyContinue | Where-Object { $keepIds -notcontains [string]$_.Id } | Stop-Process -Force
    Add-Content -LiteralPath ($LockFile + ".watch.log") -Value "$(Get-Date -Format s) run $RunPid died holding the lock as '$Name'; released"
}
