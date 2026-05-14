# API documentation — Farm Supervisor backend

**Base URL (development):** `http://127.0.0.1:3001`  
**REST prefix:** `/api` (legacy), `/api/v1`, `/api/v2` — same route tree on v1; v2 may wrap feature-flagged behaviour.

**Full REST root:** `{BASE}/api/...` (e.g. `http://127.0.0.1:3001/api/tasks`).

**Health (unauthenticated):**

- `GET /health` or `GET /api/health`
- `GET /ready` or `GET /api/ready` — DB readiness
- `GET /api/metrics` — counters / queue snapshot

---

## Authentication

### Login

**`POST /api/auth/login`** (same handler mounted at **`POST /api/supervisor/login`**)

**Request**

```json
{
  "username": "worker1",
  "password": "secret",
  "role": "worker"
}
```

`role` is optional; if sent, it must match the account’s role (`worker` | `supervisor`).

**Response (200)**

```json
{
  "success": true,
  "message": "Login successful",
  "token": "<JWT>",
  "refreshToken": "<JWT>",
  "user": {
    "id": 12,
    "role": "worker",
    "fullName": "Ahmad",
    "email": "ahmad@farm.local",
    "username": "ahmad",
    "employeeCode": "EMP-001",
    "status": "Active",
    "profileImage": null,
    "phone": null,
    "createdAt": "...",
    "lastLogin": "..."
  }
}
```

**Subsequent requests:** header `Authorization: Bearer <token>`.

JWT payload (typical): `userId` / `sub`, `role`, `farmId` — verified in `backend/utils/auth.js` and Socket.IO middleware.

### Signup

**`POST /api/auth/signup`** — full registration body (see `backend/routes/auth.js`): name, email, password, `role`, optional worker profile fields.

**`POST /api/users`** — programmatic user create (used by Worker app signup): `name`, `email`, `username`, `password`, `phone`, `role`, worker fields (`skills`, `availability`, etc.).

### Logout

**`POST /api/auth/logout`** — returns success JSON (stateless friendly).

### Profile (supervisor-oriented routes on same router)

Examples: `GET /api/auth/profile`, `PUT /api/auth/profile`, `PUT /api/auth/change-password`, `GET /api/auth/profile/:id`.

---

## Tasks

### List tasks

**`GET /api/tasks`**

Query parameters (non-exhaustive): `status`, `priority`, `area`, `search`, **`workerId`** (filters `assigned_to_id`), `fromDate`, `toDate`, `page`, `limit`.

**Response**

```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "title": "Harvest Block A",
      "status": "Pending",
      "priority": "Medium",
      "progress": 0,
      "assigned_to_id": 5,
      "start_date": "2026-05-01",
      "end_date": "2026-05-10",
      "assigned_to_name": "Worker Name",
      "created_by_name": "Supervisor Name"
    }
  ],
  "page": 1,
  "limit": 25,
  "total": 1
}
```

### Create task (supervisor)

**`POST /api/tasks`**

**Request (minimal)**

```json
{
  "title": "Fertilize row 4",
  "taskType": "Maintenance",
  "startDate": "2026-05-14",
  "endDate": "2026-05-15",
  "assignedToId": 5,
  "createdBySupervisorId": 1,
  "priority": "High",
  "areaName": "Phase 1",
  "assetName": "Tractor 2"
}
```

Optional: `description`, `taskSubtype`, `areaId`, `assetId`, `clientRequestId` / header `x-idempotency-key` for deduplication.

**Response (201)**

```json
{
  "success": true,
  "data": { "id": 42, "status": "Pending", "..." : "..." },
  "message": "Task created successfully"
}
```

### Get / update / delete

| Method | Path | Notes |
|--------|------|--------|
| GET | `/api/tasks/:id` | Task detail |
| PUT | `/api/tasks/:id` | Update fields |
| DELETE | `/api/tasks/:id` | Remove task |

### Assign worker

**`POST /api/tasks/:id/assign`**

```json
{ "workerId": 5, "workerName": "Optional display name" }
```

### Task status workflow (worker)

**`PATCH /api/tasks/:id/status`**

Allowed statuses: **`Pending`**, **`In Progress`**, **`Completed`**. Valid transitions: Pending → In Progress → Completed.

**Request**

```json
{
  "status": "In Progress",
  "workerId": 5,
  "progress": 40,
  "note": "Started row 1"
}
```

`workerId` (or `changedByUserId`) **must** match `tasks.assigned_to_id` or the API returns **403**.

**Response**

```json
{
  "success": true,
  "data": { "id": 42, "status": "In Progress", "progress": 40, "...": "..." }
}
```

---

## Task workflow (summary)

1. **Supervisor** creates a task (`POST /tasks`) with optional `assignedToId`, or creates then **`POST /tasks/:id/assign`**.
2. Initial status is typically **Pending**.
3. **Worker** accepts work on the ground → **`PATCH /tasks/:id/status`** with `In Progress` and `workerId`.
4. **Worker** submits proof (photo metadata) → **`POST /tasks/:id/photos`** (see below).
5. **Worker** completes → **`PATCH`** with `Completed` (progress forced to **100**).

**Realtime:** on create/assign/update, Socket.IO may emit `taskCreated`, `taskUpdated`, `jobAssigned`, **`newWork`** (worker room), etc., depending on code path (`backend/routes/tasks.js`, `src/realtime/event-emitter.js`).

---

## Worker proof / photo upload (canonical backend)

The **authoritative** endpoint is **JSON** (not multipart):

### List photos

**`GET /api/tasks/:taskId/photos`**

Returns paginated rows from `task_photos`.

### Submit proof

**`POST /api/tasks/:taskId/photos`**

**Request**

```json
{
  "imageUri": "data:image/jpeg;base64,/9j/4AAQ...",
  "caption": "Row 3 completed",
  "workerId": 5,
  "workerName": "Ahmad",
  "aiResult": { "verified": true, "confidence": 0.92 },
  "gpsVerified": true,
  "gpsDistance": 12.4
}
```

- **`imageUri`** is required (base64 data URL or similar string persisted then processed by a queue worker).
- Server queues **`photo.process`** job; responds **201** with `data` including `processing_status` (e.g. `queued`) and optional `jobKey`.

**Response (201)**

```json
{
  "success": true,
  "data": {
    "id": 99,
    "task_id": 42,
    "image_url": "processing://pending",
    "processing_status": "queued",
    "caption": "Row 3 completed",
    "worker_id": 5
  },
  "message": "Photo metadata saved and processing queued"
}
```

### Worker app client note (integration gap)

`worker/services/api.ts` currently calls **`POST /photos/upload`** with **multipart** `FormData`. That route is **not** implemented on the Farm Supervisor backend. For end-to-end proof upload against this API, align the Worker client with **`POST /api/tasks/:id/photos`** and the JSON body above (e.g. read file as base64), or add a thin multipart adapter on the server.

---

## Users & workers

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/users` | List; query `role`, `status`, filters |
| GET | `/api/users/:id` | Detail |
| POST | `/api/users` | Create worker or supervisor |
| PUT | `/api/users/:id` | Update |
| DELETE | `/api/users/:id` | Delete |

**`/api/workers`** — same router with default `role=worker` (legacy alias).

---

## Areas, blocks, trees

Base: **`/api/areas`**

Includes CRUD for areas, blocks (`/areas/:id/blocks`, `/areas/blocks`, …), and trees. See `Farm-supervisor/backend/routes/areas.js` for the full route list (order matters for Express).

---

## Assets

| Method | Path |
|--------|------|
| GET/POST | `/api/assets` |
| GET/PUT/DELETE | `/api/assets/:id` |

---

## Dashboard

| Method | Path |
|--------|------|
| GET | `/api/dashboard` |
| GET | `/api/dashboard/weather` |
| GET | `/api/dashboard/overview` |
| GET | `/api/dashboard/announcements` |
| POST | `/api/dashboard/announcements/:id/read` |
| GET | `/api/dashboard/activity` |

---

## AI chat

Base: **`/api/ai-chat`**

| Method | Path |
|--------|------|
| GET | `/api/ai-chat` |
| POST | `/api/ai-chat` |
| POST | `/api/ai-chat/stream` |
| POST | `/api/ai-chat/insights` |
| POST | `/api/ai-chat/analyze-image` |

Requires provider configuration (`OPENAI_API_KEY`, etc.) in environment.

---

## Worker recommendations

Base: **`/api/recommend-workers`**

- `GET /`
- `POST /selection`
- `POST /feedback`

---

## Domain modules (duplicate / cleaner surface)

| Prefix | Example |
|--------|---------|
| `/api/domain/tasks` | `GET /`, `POST /`, `PATCH /:id/status`, `GET /:id/photos` |
| `/api/domain/workers` | recommendations |
| `/api/domain/ai` | `POST /query` |

---

## Socket.IO

- **URL:** `{BASE}` (no `/api` suffix) — same host as HTTP.
- **Path:** `/socket.io`
- **Auth:** JWT in `handshake.auth.token` or `Authorization: Bearer …`
- **Worker rooms:** `worker:{id}` (and legacy `worker-{id}`)
- **Supervisor rooms:** `supervisor:{id}`, legacy `supervisor`, etc.
- **Client events:** `join-worker`, `join-supervisor`, `join-farm`, `joinSupervisor`
- **Server events (examples):** `newWork`, `taskCreated`, `taskUpdated`, `jobAssigned`, `photoUploaded`, `aiInsightReady`, `workerCreated`

---

## Worker app: other client methods (not on main backend)

`worker/services/api.ts` also defines helpers for **`/photos/*`**, **`/locations/*`**, **`/ai/*`**, **`/chatbot/*`** — these are **not** provided by `Farm-supervisor/backend` as named here. Treat them as **placeholders** unless you add matching routes or a BFF.

---

## Error shape

Many routes return:

```json
{
  "success": false,
  "error": "Human readable message"
}
```

or `{ "success": false, "message": "..." }` on auth routes. HTTP status codes follow usual REST semantics (400 / 401 / 403 / 404 / 409 / 500).
