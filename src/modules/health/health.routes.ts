import type { FastifyInstance } from "fastify";
import { isServiceReady } from "./health.service.js";

export async function healthRoutes(app: FastifyInstance) {
  app.get("/health", async (_request, reply) => {
    try {
      const ready = await isServiceReady();

      if (!ready) {
        return reply.code(503).send({
          status: "not_ready",
        });
      }

      return reply.code(200).send({
        status: "ok",
      });
    } catch (error) {
      app.log.error(error, "Health check failed");

      return reply.code(503).send({
        status: "not_ready",
      });
    }
  });
}