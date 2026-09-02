#!/bin/bash
# Round-5 apply wave 1: e_pulse all 6 langs + Coolant_Gear NL.
# Deliberately ';'-sequenced, NOT &&: apply_all exits nonzero on any gate
# problem while still saving every aep, and the second apply must run anyway.
cd /c/Users/ThomasCortebeeck/wolfoil/video-localization
python scripts/apply_all.py --workbooks workbooks-client --projects CH_e_pulse --force > run-logs/r5_apply_epulse_all_2026-08-12.log 2>&1
python scripts/apply_all.py --workbooks workbooks-client --langs NL --projects CH_Product_Coolant_Gear --force > run-logs/r5_apply_cg_nl_2026-08-12.log 2>&1
echo "wave1 applies finished"
