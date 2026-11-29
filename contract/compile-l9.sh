#!/bin/bash
# Ledger 9 build: Compact 0.36.1, with proving keys, into build-l9 (the submitted build/ stays Compact 0.30.0).
source $HOME/.local/bin/env
cd /mnt/c/Users/Admin/Desktop/projects/midnightntwrk/contract
start=$(date +%s)
compact compile +0.36.1 src/equilux.compact build-l9 2>&1 | tail -20
echo "exit=${PIPESTATUS[0]} seconds=$(( $(date +%s) - start ))"
ls -la build-l9/keys | awk '{print $5, $9}'
