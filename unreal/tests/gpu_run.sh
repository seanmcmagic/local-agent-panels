#!/usr/bin/env bash
# Run one GPU job under the shared GPU lock, and give the lock back however the job ends (shared LESSONS.md #6).
#   bash gpu_run.sh <lock-name> <command> [args...]
# - normal exit, error, Ctrl+C, TERM: a shell trap gives the lock back.
# - hard kill (TaskStop, taskkill /F), which skips traps: a hidden watcher process, started outside this
#   process tree, waits for this shell's Windows PID to die, then gives the lock back if it is still ours
#   and stops any UnrealEditor this run started (KILL_ON_DEATH, default "UnrealEditor").
# GPU_LOCK_SH (required): your GPU lock script, called as `take|give|who <name>`.
set -u
NAME="$1"; shift
LOCK_SH="${GPU_LOCK_SH:-}"
[ -n "$LOCK_SH" ] && [ -f "$LOCK_SH" ] || { echo "gpu_run.sh: set GPU_LOCK_SH to your GPU lock script, or run the test directly"; exit 2; }
LOCK_FILE="$(dirname "$LOCK_SH")/gpu.lock"
KILL="${KILL_ON_DEATH:-UnrealEditor}"

bash "$LOCK_SH" take "$NAME" || exit 1
give() { bash "$LOCK_SH" give "$NAME"; }
trap 'give; exit 130' INT TERM HUP
trap 'give' EXIT

WINPID=$(cat /proc/$$/winpid)
WLOCK=$(cygpath -w "$LOCK_FILE")
BEFORE=$(powershell -NoProfile -Command "(Get-Process $KILL -ErrorAction SilentlyContinue).Id -join ','")
WATCH=$(cygpath -w "$(dirname "$0")/gpu_lock_watch.ps1")
powershell -NoProfile -Command "Start-Process powershell -WindowStyle Hidden -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File','\"$WATCH\"','-RunPid','$WINPID','-LockFile','\"$WLOCK\"','-Name','$NAME','-Kill','$KILL','-Keep','\"$BEFORE\"'"

"$@"
