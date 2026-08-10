import Fastify from "fastify";
import { healthRoutes } from "./modules/health/health.routes.js";
import { logsRoutes } from "./modules/logs/logs.routes.js";

export function buildApp() {
  const app = Fastify({
    logger: true,
  });
  
  app.register(healthRoutes);
  app.register(logsRoutes);


  return app;
}