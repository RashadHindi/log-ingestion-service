import { buildApp } from "./app.js";
import { config } from "./config/config.js";
import { startRetentionWorker } from "./modules/retention/retention.worker.js";

const app = buildApp();
const retentionTimer = startRetentionWorker(app.log);

app.addHook("onClose", async () => {
  clearInterval(retentionTimer);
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