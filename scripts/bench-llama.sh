#!/usr/bin/env bash
# Start the local assessment model by hand for a benchmark, with exactly the flags llama-swap
# uses for qwen4-35b-a3b, except --ctx-size and --n-cpu-moe. Loopback only, port 5999.
# Refuses to start while llama-swap has any model loaded (never two large models at once).
# Usage: scripts/bench-llama.sh <ctx> <n-cpu-moe> [log]   → prints load seconds and GPU memory.
# Stop with: kill "$(cat /mnt/data/ielts-atlas/benchmarks/bench-llama.pid)"
set -euo pipefail
ctx=$1 moe=$2
dir=/mnt/data/ielts-atlas/benchmarks
log=${3:-$dir/ctx-$ctx-moe$moe.log}
running=$(curl -s 127.0.0.1:11434/running)
if [[ "$running" != *'"running":[]'* ]]; then echo "llama-swap has a model loaded: $running" >&2; exit 1; fi
rt=/mnt/data/qwen4-35b-a3b/runtime
start=$(date +%s.%N)
LD_LIBRARY_PATH=$rt/llama-b13075:$rt/cudart-llama-b13075 nohup $rt/llama-b13075/llama-server \
  --model /mnt/data/qwen4-35b-a3b-uncensored/models/Qwen4-35B-A3B-Uncensored-AD-IQ3_S-00001-of-00002.gguf \
  --alias qwen4-35b-a3b --host 127.0.0.1 --port 5999 --ctx-size "$ctx" --parallel 1 --threads 4 --threads-batch 8 \
  --batch-size 1024 --ubatch-size 512 --n-gpu-layers all --fit off --n-cpu-moe "$moe" --load-mode mmap --lazy-mode on \
  --override-tensor per_layer_token_embd=CPU --no-mmproj --cache-ram 0 >"$log" 2>&1 &
echo $! >"$dir/bench-llama.pid"
for _ in $(seq 1 600); do
  if curl -sf 127.0.0.1:5999/health >/dev/null 2>&1; then
    printf '{"ctx":%s,"moe":%s,"loadSeconds":%.1f,"gpuUsedMiB":%s}\n' "$ctx" "$moe" "$(echo "$(date +%s.%N) - $start" | bc)" "$(nvidia-smi --query-gpu=memory.used --format=csv,noheader,nounits)"
    exit 0
  fi
  if ! kill -0 "$(cat "$dir/bench-llama.pid")" 2>/dev/null; then echo "server exited; see $log" >&2; tail -5 "$log" >&2; exit 2; fi
  sleep 1
done
echo "timeout" >&2; exit 3
