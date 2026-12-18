// Resource monitor for local-model benchmarks: GPU memory and processes, Frigate detector and
// camera rates, host RAM. One JSON line per sample. Read-only; touches nothing.
// Usage: node scripts/ai-monitor.mjs <out.jsonl> [intervalSeconds=5]
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";

const [out, every = "5"] = process.argv.slice(2);
if (!out) throw new Error("usage: ai-monitor.mjs <out.jsonl> [intervalSeconds]");
const sh = (cmd, args) => {
  try {
    return execFileSync(cmd, args, { encoding: "utf8", timeout: 4000 });
  } catch {
    return "";
  }
};
async function sample() {
  const [used, total, util] = sh("nvidia-smi", ["--query-gpu=memory.used,memory.total,utilization.gpu", "--format=csv,noheader,nounits"]).trim().split(/,\s*/).map(Number);
  const procs = sh("nvidia-smi", ["--query-compute-apps=pid,process_name,used_memory", "--format=csv,noheader,nounits"])
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      const [pid, name, mem] = l.split(/,\s*/);
      return { pid: Number(pid), name: name.split("/").pop(), mib: Number(mem) };
    });
  const mem = Object.fromEntries(readFileSync("/proc/meminfo", "utf8").split("\n").filter(Boolean).map((l) => [l.split(":")[0], Number.parseInt(l.split(":")[1], 10)]));
  let frigate = null;
  try {
    const s = await (await fetch("http://127.0.0.1:5000/api/stats", { signal: AbortSignal.timeout(3000) })).json();
    frigate = {
      inferenceMs: Object.values(s.detectors ?? {})[0]?.inference_speed ?? null,
      cameras: Object.fromEntries(Object.entries(s.cameras ?? {}).map(([k, v]) => [k, { camera: v.camera_fps, process: v.process_fps, skipped: v.skipped_fps }])),
    };
  } catch {
    frigate = { error: "stats unavailable" };
  }
  let running = null;
  try {
    running = (await (await fetch("http://127.0.0.1:11434/running", { signal: AbortSignal.timeout(3000) })).json()).running?.map((r) => `${r.model}:${r.state}`);
  } catch {}
  appendFileSync(out, `${JSON.stringify({ at: new Date().toISOString(), gpu: { usedMiB: used, totalMiB: total, util }, gpuProcesses: procs, ramAvailableMiB: Math.round(mem.MemAvailable / 1024), swapUsedMiB: Math.round((mem.SwapTotal - mem.SwapFree) / 1024), frigate, llamaSwap: running })}\n`);
}
await sample();
setInterval(sample, Number(every) * 1000);
