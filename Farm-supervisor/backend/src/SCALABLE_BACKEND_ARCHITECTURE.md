# Scalable Farm Supervisor Backend

## Text Architecture Diagram

```text
Clients (Supervisor App, Worker App)
        |
        v
API Gateway (Express + Correlation IDs + Logging + Error Middleware)
        |
        +--> Domain Modules (auth, tasks, workers, assets, areas, ai)
        |        - route -> controller -> service -> repository
        |        - stateless APIs
        |
        +--> Infra Layer
        |        - Cache Service (Redis, memory fallback)
        |        - Queue Service (BullMQ, in-process fallback)
        |        - Realtime Service (Socket.IO)
        |
        +--> PostgreSQL (source of truth)
                 - tasks, workers, task_photos, ai_insights, recommendation events
```

## Folder Structure

```text
backend/
  src/
    modules/
      auth/
      tasks/
      workers/
      assets/
      areas/
      ai/
    infra/
      cache/
        cache.service.js
      queue/
        queue.service.js
      realtime/
        socket.js
        event-emitter.js
    middleware/
      request-context.js
      request-logger.js
      error-handler.js
    SCALABLE_BACKEND_ARCHITECTURE.md
```

## Scalability Principles Applied

- **Modular domains:** each feature isolated by route/controller/service/repository.
- **Stateless API:** no server-side user session requirement; correlation and idempotency headers for retry-safe behavior.
- **Horizontal scaling ready:** queue and cache abstractions support Redis-backed distributed workers and shared cache.
- **Fast reads:** cache for frequent list queries; compact prompt context for AI endpoints.
- **Failure tolerance:** queue retries for async jobs, idempotent task creation, centralized error handling.

## Example Refactor: Task Creation Flow (Resilient)

1. `POST /api/domain/tasks`
2. Controller validates and delegates only.
3. Service performs business logic:
   - checks required fields
   - computes supervisor ID
   - calls repository create with transaction + idempotency key (`client_request_id`)
4. Repository transaction:
   - dedupe by `client_request_id`
   - insert task and commit atomically
5. Service post-commit actions:
   - invalidate `tasks:list:*` cache prefix
   - enqueue async side effects (AI/notifications where applicable)
   - emit realtime events (best-effort; DB state already committed)
6. Response returns created task or idempotent existing record.

This ensures retries do not duplicate tasks and partial side-effect failures do not corrupt DB state.
