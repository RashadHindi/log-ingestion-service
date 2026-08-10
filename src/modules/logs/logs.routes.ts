import type { FastifyInstance } from "fastify";
import { ingestLogs } from "./logs.service.js";

export async function logsRoutes(app: FastifyInstance) {
  app.post("/logs", async (request, reply) => {
    const result = await ingestLogs(request.body);

    if (result.type === "invalid_request") {
      return reply.code(400).send({
        error: result.error,
      });
    }

    if (result.type === "all_rejected") {
      return reply.code(400).send({
        accepted: result.accepted,
        rejected: result.rejected,
      });
    }

    return reply.code(200).send({
      accepted: result.accepted,
      rejected: result.rejected,
    });
  });
}