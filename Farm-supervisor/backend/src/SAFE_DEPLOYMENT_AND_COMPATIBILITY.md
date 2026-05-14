# Safe Deployment and Backward Compatibility Strategy

## API versioning strategy

- Keep existing endpoints under `/api/*` (legacy compatibility).
- Add explicit versions:
  - `/api/v1/*` for stable mobile contract.
  - `/api/v2/*` for gradual new behavior.
- Rule: fields can be added, but existing keys/types in v1 must never be removed/renamed.
- Rollout:
  1. Ship backend with v2 disabled by feature flags.
  2. Update a small percentage of clients to call `/api/v2`.
  3. Observe logs/metrics.
  4. Gradually increase v2 traffic.

## Feature flag strategy

- Flag defaults come from environment variables.
- Runtime overrides stored in cache for instant rollback.
- Example flags:
  - `aiV2Responses`
  - `workerRecommendationsV2`
  - `realtimeOutboxV2`
- Emergency rollback: set runtime override to `false` without redeploy.

## Zero-downtime deployment strategy

- Use rolling updates with at least one healthy instance kept alive.
- Readiness endpoint (`/ready`) returns `503` during shutdown to stop new traffic.
- Graceful shutdown sequence on `SIGTERM`/`SIGINT`:
  1. mark instance as shutting down,
  2. stop accepting new connections (`server.close()`),
  3. finish in-flight requests,
  4. close DB pool,
  5. exit.
- Force timeout guard to avoid hanging process.

## Safe migration strategy

- Adopt expand-and-contract:
  1. **Expand**: add nullable/new columns, keep old columns.
  2. **Dual-write**: write old+new format.
  3. **Dual-read**: read new field with fallback to old field.
  4. **Backfill**: migrate old rows asynchronously.
  5. **Contract**: remove old field only in a later major version.
- Never perform destructive schema changes in same release as app behavior changes.

## Handling mixed old/new data formats

- Readers should prioritize new structure and fallback to legacy:
  - Example: `metadata_json` preferred, fallback to derived defaults.
- Responses should preserve legacy keys for v1 and legacy `/api/*` paths.

## Operational checks before promotion

- `/health` is alive.
- `/ready` confirms dependencies.
- `/api/metrics` shows stable error rate, p95 latency, queue backlog.
- Alerts do not show sustained high error or failed AI jobs.
