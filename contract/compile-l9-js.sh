#!/bin/bash
source $HOME/.local/bin/env
cd /mnt/c/Users/Admin/Desktop/projects/midnightntwrk/contract
compact compile +0.36.1 --skip-zk src/equilux.compact build-l9-js 2>&1 | tail -20
echo "exit=${PIPESTATUS[0]}"
ls build-l9-js
