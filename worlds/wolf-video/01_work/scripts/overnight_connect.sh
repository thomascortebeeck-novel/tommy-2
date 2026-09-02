#!/usr/bin/env bash
# overnight_connect.sh - wait out the current re-render chain, then finish every
# remaining CONNECT comp across IT/DE/NL/RU and loop until the verifier passes.
#
# Handover rather than a second driver running beside the first: two aerender
# instances on this machine expanded the pagefile ~20 GB, drove free disk from
# 54 GB to 0 twice and froze both in-flight renders for 40 minutes. PAR=1, one
# driver at a time, no exceptions.
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
LOG="$ROOT/01_work/overnight_connect.log"

say() { echo "[$(date +%H:%M:%S)] $*" >> "$LOG"; }

: > "$LOG"
say "waiting for the current chain to finish"
for i in $(seq 1 400); do
  if grep -q "CHAIN-FINISHED" "$ROOT/01_work/rerender_chain_0826.log" 2>/dev/null; then
    say "chain finished"
    break
  fi
  sleep 30
done

# Belt and braces: the chain writes CHAIN-FINISHED before its last aerender has
# necessarily exited. Gate on the PROCESS, which is the thing that actually
# competes for memory.
for i in $(seq 1 60); do
  n="$(powershell -NoProfile -Command "@(Get-Process aerender -EA SilentlyContinue).Count" | tr -d '\r')"
  [ "${n:-0}" = "0" ] && break
  say "aerender still up ($n) - waiting"
  sleep 30
done

say "starting finish_connect.py IT DE NL RU"
python "$ROOT/01_work/scripts/finish_connect.py" IT DE NL RU >> "$LOG" 2>&1
say "finish_connect exited with $?"
