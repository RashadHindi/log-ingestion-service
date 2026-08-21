# Log Ingestion and Query Service

[![CI](https://github.com/RashadHindi/log-ingestion-service/actions/workflows/ci.yml/badge.svg)](https://github.com/RashadHindi/log-ingestion-service/actions/workflows/ci.yml)

A high-throughput log ingestion, query, aggregation, and retention service built with TypeScript, Fastify, PostgreSQL, and Docker.

The service accepts structured log batches, validates entries independently, stores accepted logs durably in PostgreSQL, supports filtering and cursor-based pagination, provides time-bucketed aggregation, and automatically removes expired data.

## Tech Stack

- Node.js 22
- TypeScript
- Fastify
- PostgreSQL 16
- node-postgres (`pg`) for direct SQL access
- node-pg-migrate for database migrations
- Docker and Docker Compose
- Node.js built-in test runner

No ORM is used. Database access is implemented using parameterized SQL through `pg`.

---

## Quick Start

The complete application starts with zero manual setup:

```bash
docker compose up
```

The service becomes available at:

```text
http://localhost:8080
```

Docker Compose automatically:

- starts PostgreSQL,
- waits until PostgreSQL is healthy,
- runs all database migrations,
- starts the Fastify application.

No `.env` file or manual database setup is required.

To stop the service:

```bash
docker compose down
```

To remove the containers and database volumes:

```bash
docker compose down -v
```

`-v` deletes the PostgreSQL data volume and should only be used when a completely fresh database is desired.

---

## API

The required API consists of four endpoints:

```text
GET  /health
POST /logs
GET  /logs
GET  /logs/aggregate
```

### GET /health

Returns HTTP 200 when the service is ready to accept traffic.

Example:

```bash
curl http://localhost:8080/health
```

Response:

```json
{
  "status": "ok"
}
```

### POST /logs

Ingests a batch of structured logs.

A batch may contain one or more log entries.

Example request:

```bash
curl -X POST http://localhost:8080/logs \
  -H "Content-Type: application/json" \
  -d '{
    "logs": [
      {
        "timestamp": "2026-07-20T14:32:01.123Z",
        "level": "error",
        "service": "checkout",
        "message": "payment declined",
        "attributes": {
          "user_id": "42",
          "region": "eu-west",
          "retries": 3
        }
      }
    ]
  }'
```

Each log must contain:

| Field | Requirement |
| --- | --- |
| `timestamp` | Valid ISO 8601 timestamp and no more than five minutes in the future |
| `level` | `debug`, `info`, `warn`, or `error` |
| `service` | Non-empty string |
| `message` | Non-empty string |
| `attributes` | Optional flat object containing string, number, or boolean values |

Entries are validated independently.

If at least one entry is valid, the service accepts the valid entries and returns HTTP 200.

Example:

```json
{
  "accepted": 1,
  "rejected": []
}
```

If part of a batch is invalid:

```json
{
  "accepted": 2,
  "rejected": [
    {
      "index": 1,
      "reason": "level must be debug, info, warn, or error"
    }
  ]
}
```

HTTP 400 is returned when all entries are rejected, the JSON is malformed, or the top-level request structure is invalid.

Accepted logs are persisted to PostgreSQL before a successful response is returned.

### GET /logs

Queries stored logs.

All filters are optional and may be combined.

| Parameter | Description |
| --- | --- |
| `service` | Exact service-name match |
| `level` | Exact level match |
| `since` | Inclusive start timestamp |
| `until` | Exclusive end timestamp |
| `attr.<key>` | Attribute equality compared as strings |
| `q` | Case-insensitive substring search on message |
| `limit` | Number of results, default 100, maximum 1000 |
| `cursor` | Opaque cursor returned by a previous response |

Example:

```bash
curl "http://localhost:8080/logs?service=checkout&level=error&limit=100"
```

Example response:

```json
{
  "logs": [
    {
      "id": "123",
      "timestamp": "2026-07-20T14:32:01.123Z",
      "level": "error",
      "service": "checkout",
      "message": "payment declined",
      "attributes": {
        "user_id": "42"
      }
    }
  ],
  "next_cursor": null
}
```

Results are ordered by:

```text
timestamp DESC, id DESC
```

The `id` provides deterministic ordering when multiple logs have the same `timestamp`.

### Cursor Pagination

Pagination uses keyset/cursor pagination instead of `OFFSET`.

Internally, the cursor contains the timestamp and ID of the last item returned. The cursor is encoded before being returned to the client and should be treated as opaque.

The query for the next page continues after:

```text
(timestamp, id)
```

from the previous page.

This avoids the increasing cost and instability associated with large SQL offsets.

`next_cursor` is null when no additional page exists.

### GET /logs/aggregate

Returns time-bucketed log counts.

Required parameters:

| Parameter | Description |
| --- | --- |
| `since` | Inclusive start timestamp |
| `until` | Exclusive end timestamp |
| `bucket` | `1m`, `5m`, `1h`, or `1d` |

Optional parameters:

| Parameter | Description |
| --- | --- |
| `service` | Exact service filter |
| `level` | Exact level filter |
| `attr.<key>` | Attribute equality |
| `q` | Message substring filter |
| `group_by` | `service` or `level` |

Example:

```bash
curl "http://localhost:8080/logs/aggregate?since=2026-07-20T14:00:00Z&until=2026-07-20T15:00:00Z&bucket=1m&group_by=service"
```

Example response:

```json
{
  "buckets": [
    {
      "start": "2026-07-20T14:00:00.000Z",
      "group": "checkout",
      "count": 118
    }
  ]
}
```

Results are ordered by bucket start time in ascending order.

When `group_by` is not provided, `group` is null.

---

## Architecture

The project is organized by feature and separates HTTP concerns, validation/business logic, persistence, and SQL construction.

```text
Client
  |
  v
Fastify routes
  |
  v
Services / validation
  |
  v
Repositories
  |
  v
Parameterized SQL
  |
  v
PostgreSQL
```

The main modules are:

```text
src/
├── app.ts
├── server.ts
├── config/
├── db/
└── modules/
    ├── health/
    ├── logs/
    ├── retention/
    └── rollup/
```

`app.ts` builds the Fastify application and registers routes.

`server.ts` starts the HTTP server and background retention and rollup workers.

The logs module separates:

```text
routes       -> HTTP request/response handling
schemas      -> request and query validation
service      -> application workflow
repository   -> database persistence
queries      -> SQL construction
cursor       -> pagination cursor encoding/decoding
types        -> shared TypeScript data structures
```

---

## Database Schema

PostgreSQL is the source of truth for all stored logs.

### `logs`

The primary table stores the complete raw log.

| Column | Type | Description |
| --- | --- | --- |
| `id` | `BIGINT` identity PK | Unique deterministic tie-breaker |
| `timestamp` | `TIMESTAMPTZ` | Log timestamp |
| `level` | `TEXT` | `debug`, `info`, `warn`, or `error` |
| `service` | `TEXT` | Source service |
| `message` | `TEXT` | Log message |
| `attributes` | `JSONB` | Arbitrary flat attributes |

The database also enforces the allowed log levels using a `CHECK` constraint.

### `log_minute_rollups`

Stores pre-aggregated counts at one-minute granularity.

```text
bucket_start
service
level
log_count
```

Its primary key is:

```text
(bucket_start, service, level)
```

These rows allow large time-range aggregation queries to avoid repeatedly scanning the complete raw log table.

### `log_rollup_queue`

Stores compact summaries of newly inserted log batches waiting to be merged into the permanent minute rollup table.

```text
id
bucket_start
service
level
log_count
```

The ingestion transaction inserts the raw logs and their compressed rollup summaries atomically.

A background worker later merges queue rows into `log_minute_rollups` and removes the processed queue rows.

This design prevents every concurrent ingestion request from updating the same rollup rows directly, which would create row-lock contention.

### `rollup_state`

Created during the rollup migration to support the initial backfill/checkpoint of existing raw logs when the rollup table was introduced.

---

## Index Design

### Primary key

```text
logs_pkey (id)
```

Provides uniqueness for each log.

### Timestamp + ID index

```text
(timestamp DESC, id DESC)
```

This index supports:

- descending log queries,
- time-range filtering,
- deterministic ordering,
- keyset pagination.

### Message trigram index

```text
GIN (message gin_trgm_ops)
```

The PostgreSQL `pg_trgm` extension is used to accelerate case-insensitive substring searches performed by the `q` filter.

During performance testing, substring search over approximately one million rows dropped from roughly hundreds of milliseconds without the trigram index to single-digit milliseconds with it.

The index increases ingestion/index-maintenance work, but was retained because message substring search is part of the required query contract.

---

## Attribute Storage Strategy

Log attributes are stored in PostgreSQL `JSONB`.

Example:

```json
{
  "user_id": "42",
  "region": "eu-west",
  "retries": 3,
  "cached": true
}
```

`JSONB` was selected because the attribute keys are arbitrary and cannot be known in advance.

Creating a separate relational column for every possible attribute would not support dynamic user-defined keys.

Attribute equality queries use PostgreSQL text extraction:

```sql
attributes ->> $key = $value
```

This intentionally follows the API contract that attribute values are compared as strings.

No index is created for every arbitrary attribute key because the possible keys are unbounded and maintaining many dynamic indexes would increase write cost and storage usage.

This means arbitrary attribute filters can be slower than indexed service/time/message queries, especially over large time ranges.

---

## Aggregation Strategy

Raw aggregation over a large log table became a performance bottleneck during concurrent ingestion.

To reduce this cost, the service implements pre-aggregated one-minute rollups.

For aggregation queries that only use dimensions represented by the rollups, the query is divided into:

```text
first partial minute  -> raw logs
complete middle       -> permanent minute rollups + pending queue
last partial minute   -> raw logs
```

The complete middle portion can be answered using compact summary rows instead of scanning large numbers of raw logs.

Pending queue summaries are included in aggregation queries so recently ingested data remains visible even before the background rollup worker has merged it into the permanent rollup table.

Queries containing `q` or arbitrary attribute filters fall back to the raw logs table because those dimensions are not stored in the rollup table.

---

## Rollup Reliability

The raw log insert and rollup-queue summary are written as one PostgreSQL statement.

Therefore a successful ingestion response is not returned with only an in-memory copy of the data.

The rollup worker processes queue rows inside a transaction using:

```sql
FOR UPDATE SKIP LOCKED
```

Processed counts are added to `log_minute_rollups`, and the exact queue rows are deleted in the same transaction.

A failed transaction rolls back both operations, preventing partial rollup updates.

---

## Retention Strategy

Retention is configurable through environment variables.

Default configuration:

| Variable | Default | Description |
| --- | --- | --- |
| `RETENTION_DAYS` | `30` | Age after which logs are eligible for deletion |
| `RETENTION_BATCH_SIZE` | `5000` | Maximum raw rows removed in one cleanup |
| `RETENTION_INTERVAL_MS` | `60000` | Cleanup attempt interval |

Expired data is removed in small batches rather than using one large delete.

This reduces the risk of:

- long-running transactions,
- large lock durations,
- sudden database load,
- excessive table bloat.

Retention also keeps the permanent rollup table consistent with the raw data by subtracting counts for removed logs.

Cleanup runs in a repeatable-read transaction and defers a deletion batch when pending rollup queue work is present. This prevents retention and rollup processing from producing inconsistent counts.

---

## Configuration

The application works with no configuration when started through Docker Compose.

Available environment variables:

| Variable | Docker Compose default |
| --- | --- |
| `PORT` | `8080` |
| `DATABASE_URL` | `postgresql://logs:logs@db:5432/logs` |
| `RETENTION_DAYS` | `30` |
| `RETENTION_BATCH_SIZE` | `5000` |
| `RETENTION_INTERVAL_MS` | `60000` |

Authentication, API keys, multi-tenancy, quotas, and rate limiting are not enabled.

A plain:

```bash
docker compose up
```

therefore exposes the complete required unauthenticated API without additional setup.

---

## Performance Testing

Performance was measured using the official Foothill local benchmark CLI in full mode.

Command:

```bash
npx --yes github:Ahmad-Abbas-Foothill/logs-benchmark-cli \
  --compose ./docker-compose.yml \
  --full \
  --seed 6122026 \
  --runner docker \
  --json benchmark-report.json \
  --generator-cpus 6
```

### Test Environment

```text
Docker Desktop
Docker engine:                 10 CPUs, 8 GiB
machine speed:                 approximately 1.01x reference
application resource limit:    0.5 CPU / 256 MiB
PostgreSQL resource limit:     1 CPU / 1 GiB
load generator:                6 CPUs / 1 GiB
seeded dataset:                1,000,000 logs
ingestion batch size:          100 logs/request
aggregation query rate:        4 requests/second
```

### Official Local Benchmark Result

```text
Total score:       97.5 / 100


Correctness:       15.0 / 15
Performance:       47.5 / 50
Queries:           15.0 / 15
Reliability:       20.0 / 20
```

Scenario results:

| Scenario | Throughput | POST p95 | Aggregate p95 |
| --- | ---: | ---: | ---: |
| Load | 14,999 logs/s | 2.65 ms | 2 ms |
| Stress | 20,999 logs/s | 2.55 ms | 1 ms |
| Spike | 15,374 logs/s | 2.76 ms | 10.05 ms |
| Breakpoint | 24,374 logs/s | 2.66 ms | 1 ms |

All four scenarios completed successfully.

- HTTP error rate was 0% in every scenario
- eventual consistency passed in 4/4 scenarios
- accepted and visible record counts matched in every scenario
- there were 0 dropped iterations

The benchmark reported neither generator limitation nor service limitation.

The load scenario sustained essentially the required 15,000 logs/second.

The stress scenario sustained approximately 21,000 logs/second.

The breakpoint scenario completed at approximately 24,374 logs/second.

The benchmark awarded its sustained-throughput bonus.

### Observed Resource Usage

Resource usage was sampled with `docker stats` during the same successful official local benchmark.

| Container | Highest Sampled CPU | Highest Sampled Memory | Configured Limit |
| --- | ---: | ---: | ---: |
| Application | ~23.2% | ~55.2 MiB | 0.5 CPU / 256 MiB |
| PostgreSQL | ~55.4% | ~428.7 MiB | 1 CPU / 1 GiB |

These values are the highest observations captured during periodic sampling across the load, stress, spike, and breakpoint scenarios, rather than guaranteed instantaneous absolute peaks. Both containers remained within their configured resource limits in the sampled observations, with memory usage remaining well below the configured limits.

---

## Bottlenecks and Optimizations

Performance work was measurement-driven.

### Message substring search

A case-insensitive `%substring%` query initially required a large scan of the log table.

Measured around one million rows:

```text
before trigram index: ~351 ms
after trigram index:  ~6.5 ms
```

Optimization:

```text
PostgreSQL pg_trgm + GIN index
```

### Large aggregation queries

Raw aggregation was inexpensive in isolation but degraded significantly when performed repeatedly during heavy concurrent ingestion.

Optimization:

```text
one-minute pre-aggregated rollup table
+
compressed rollup queue
+
background rollup worker
```

This reduced the primary aggregation latency to approximately 2 ms p95 during the official load scenario.

### Pagination

Offset-based pagination was avoided.

Optimization:

```text
(timestamp, id) keyset cursor
```

This prevents later pages from requiring PostgreSQL to repeatedly skip an increasing number of rows.

### Retention

Large one-shot deletes were avoided.

Optimization:

```text
small configurable deletion batches
```

This limits transaction size and reduces disruption to ingestion.

---

## Security

All user-provided SQL values are passed through parameterized queries.

Dynamic SQL fragments such as aggregation buckets and grouping dimensions are generated only from validated/whitelisted values.

The service does not concatenate arbitrary user input directly into executable SQL.

---

## Testing

Run TypeScript validation:

```bash
npm run typecheck
```

Run the unit tests:

```bash
npm test
```

Build the application:

```bash
npm run build
```

### Integration Tests

Start the separate test PostgreSQL instance:

```bash
docker compose --profile test up -d db-test
```

Apply migrations to the test database:

```bash
DATABASE_URL=postgresql://logs:logs@localhost:5434/logs_test \
npm run migrate -- up
```

Run the integration suite:

```bash
npm run test:integration
```

The integration database is separate from the normal development database so tests may safely insert, truncate, and delete data.

## Continuous Integration

GitHub Actions runs automatically on every push and pull request.

The CI pipeline runs in a clean Ubuntu environment and verifies:

- dependency installation with `npm ci`
- TypeScript type checking
- unit tests
- production build
- PostgreSQL migrations
- integration tests against PostgreSQL

The workflow starts a temporary PostgreSQL 16 service, applies the project migrations to a fresh test database, and then runs the integration test suite.

Running CI on a clean environment helps verify that the project does not depend on local machine state and helps detect broken changes automatically.

---

## Optional / Stretch Features

### Pre-aggregated rollup tables

Status:

```text
Enabled by default
```

Configuration variables:

```text
None
```

The rollup implementation is an internal optimization and does not alter the required API contract.

It improves time-bucketed aggregation performance while preserving PostgreSQL as the source of truth.

No authentication, multi-tenancy, API keys, rate limiting, or other request restrictions are enabled by default.

---

## Known Limitations

- Arbitrary `JSONB` attribute keys are not individually indexed. Attribute-heavy queries over broad time ranges may therefore require more work than indexed queries.
- Aggregations using `q` or arbitrary attribute filters cannot use the compact rollup table and fall back to raw-log aggregation.
- The trigram message index improves substring search latency but adds storage and write-maintenance overhead.
- Retention cleanup is deliberately deferred while rollup queue work is pending; a sustained queue backlog can therefore delay expiration cleanup.
- The current architecture uses a single PostgreSQL instance and does not implement horizontal database sharding.
- Authentication, multi-tenancy, and rate limiting are not implemented.

---

## Design Summary

The main design goals were:

- durable ingestion
- correct partial-batch validation
- safe parameterized SQL
- stable cursor pagination
- fast aggregation under concurrent ingestion
- configurable low-impact retention
- zero-configuration Docker startup

The final architecture favors correctness and durability first, then uses indexes, keyset pagination, batched retention, and asynchronous pre-aggregation to meet the performance requirements without acknowledging data before PostgreSQL has accepted it.
