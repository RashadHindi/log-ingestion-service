import type { FastifyInstance } from "fastify";
import {
  ingestLogs,
  queryLogs,
  queryLogAggregation,
} from "./logs.service.js";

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

  app.get("/logs", async (request, reply) => {
  const result = await queryLogs(request.query);

  if (result.type === "invalid_query") {
    return reply.code(400).send({
      error: result.error,
    });
  }

  return reply.code(200).send({
    logs: result.logs,
    next_cursor: result.nextCursor,
  });
  
  });

  // Additional route for log aggregation
  app.get("/logs/aggregate", async (request, reply) => {
  const result = await queryLogAggregation(request.query);

  if (result.type === "invalid_query") {
    return reply.code(400).send({
      error: result.error,
    });
  }

  return reply.code(200).send({
    buckets: result.buckets,
  });
});
}

