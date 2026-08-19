const url = "http://localhost:8080/logs";

const batchSize = 100;
const concurrency = 20;
const durationMs = 30_000;

let acceptedLogs = 0;
let failedRequests = 0;
let running = true;

function createBatch() {
  const timestamp = new Date().toISOString();

  return {
    logs: Array.from({ length: batchSize }, (_, index) => ({
      timestamp,
      level: "info",
      service: "benchmark",
      message: `Benchmark log ${index}`,
      attributes: {
        region: "eu",
        retry: false,
      },
    })),
  };
}

async function worker() {
  while (running) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(createBatch()),
      });

      if (!response.ok) {
        failedRequests++;
        continue;
      }

      const body = await response.json();
      acceptedLogs += body.accepted;
    } catch {
      failedRequests++;
    }
  }
}

const start = performance.now();

const workers = Array.from(
  { length: concurrency },
  () => worker(),
);

setTimeout(() => {
  running = false;
}, durationMs);

await Promise.all(workers);

const elapsedSeconds =
  (performance.now() - start) / 1000;

const logsPerSecond =
  acceptedLogs / elapsedSeconds;

console.log("");
console.log("Benchmark results");
console.log("-----------------");
console.log(`Accepted logs:   ${acceptedLogs}`);
console.log(`Failed requests: ${failedRequests}`);
console.log(
  `Duration:        ${elapsedSeconds.toFixed(2)} s`,
);
console.log(
  `Throughput:      ${logsPerSecond.toFixed(0)} logs/sec`,
);