# Backend Domain Architecture

This backend is organized by domain modules. Each module follows a consistent layered shape:

- `*.route.js` -> HTTP route definitions
- `*.controller.js` -> request/response handling only
- `*.service.js` -> business rules and orchestration
- `*.repository.js` -> PostgreSQL data access

## Folder Structure

```text
backend/
  src/
    modules/
      auth/
        auth.route.js
        auth.controller.js
        auth.service.js
        auth.repository.js
      workers/
        workers.route.js
        workers.controller.js
        workers.service.js
        workers.repository.js
      tasks/
        tasks.route.js
        tasks.controller.js
        tasks.service.js
        tasks.repository.js
      assets/
        assets.route.js
        assets.controller.js
        assets.service.js
        assets.repository.js
      areas/
        areas.route.js
        areas.controller.js
        areas.service.js
        areas.repository.js
      ai/
        ai.route.js
        ai.controller.js
        ai.service.js
        ai.repository.js
```

## Task Relationships (explicit in the tasks module)

- `Task -> assignedTo (worker)` using `assigned_to_id` and joined worker profile.
- `Task -> createdBy (supervisor)` using `created_by_supervisor_id`.
- `Task -> photos` via `task_photos` repository query (safe fallback when table does not exist).
- `Task -> AI insights` generated in service layer (`deriveAiInsights`) and returned under `relationships.aiInsights`.

## Example Endpoints (tasks domain route)

- `GET /api/domain/tasks`
- `POST /api/domain/tasks`
- `PATCH /api/domain/tasks/:id/status`
- `GET /api/domain/tasks/:id/photos`
