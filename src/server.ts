import { buildApp } from "./app.js";
import { config } from "./config/config.js";
import { startRetentionWorker } from "./modules/retention/retention.worker.js";
import { startRollupWorker } from "./modules/rollup/rollup.worker.js";

const app = buildApp();
const retentionTimer = startRetentionWorker(app.log);
const stopRollupWorker = startRollupWorker(app.log);

app.addHook("onClose", async () => {
  clearInterval(retentionTimer);
  stopRollupWorker();
});

try {
  await app.listen({
    port: config.port,
    host: "0.0.0.0",
  });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
