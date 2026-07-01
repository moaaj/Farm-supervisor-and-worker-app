# Farm Platform — System Architecture

> **Repository:** `project-root`  
> **Apps:** Farm Supervisor (mobile) + Worker (mobile) + Shared API Backend  
> **Last updated:** June 2026

This document describes the full architecture of the farm management platform so you can analyze, optimize, and plan changes.

---

## Table of contents

1. [System overview](#1-system-overview)
2. [Repository layout](#2-repository-layout)
3. [Tech stack](#3-tech-stack)
4. [Runtime & dev topology](#4-runtime--dev-topology)
5. [Frontend architecture](#5-frontend-architecture)
6. [Backend architecture](#6-backend-architecture)
7. [Database model](#7-database-model)
8. [Task lifecycle](#8-task-lifecycle)
9. [Realtime architecture](#9-realtime-architecture)
10. [Photo & AI pipeline](#10-photo--ai-pipeline)
11. [Authentication](#11-authentication)
12. [API surface](#12-api-surface)
13. [Data flow cheat sheet](#13-data-flow-cheat-sheet)
14. [Optimization matrix](#14-optimization-matrix)

---

## 1. System overview

The platform is a **monorepo** with two Expo/React Native mobile apps and one shared Node.js backend:

| Component | Path | Role |
|-----------|------|------|
| **Farm Supervisor app** | `Farm-supervisor/` | Supervisor dashboard: tasks, workers, assets, areas, AI chat |
| **Worker app** | `worker/` | Field worker app: tasks, photo upload, map, chat |
| **Shared backend** | `Farm-supervisor/backend/` | REST API + Socket.IO + PostgreSQL (used by both apps) |

```
┌─────────────────────┐     ┌─────────────────────┐
│  Farm Supervisor    │     │     Worker App      │
│  Expo (port 8082)   │     │  Expo (port 8081)   │
└──────────┬──────────┘     └──────────┬──────────┘
           │         REST + WebSocket   │
           └────────────┬───────────────┘
                        ▼
           ┌────────────────────────────┐
           │   Shared Backend :3001     │
           │   Express + Socket.IO      │
           └────────────┬───────────────┘
                        ▼
           ┌────────────────────────────┐
           │   PostgreSQL               │
           │   database: farm_supervisor│
           └────────────────────────────┘
```

Both mobile apps authenticate with JWT, call the same `/api/*` endpoints, and subscribe to Socket.IO for live task updates.

---

## 2. Repository layout

```
project-root/
├── ARCHITECTURE.md              ← this file
├── README.md
├── DEMO.md
│
├── Farm-supervisor/             # Supervisor Expo app + backend
│   ├── app/                     # expo-router screens
│   │   ├── (tabs)/              # Dashboard, Tasks, Workers, Assets, Areas, Profile
│   │   ├── login.tsx, signup.tsx
│   │   ├── create-task.tsx, task-details.tsx
│   │   └── ai-chat.tsx, reports.tsx, ...
│   ├── components/              # UI (tasks/, ai/, ui/)
│   ├── hooks/                   # Screen orchestration hooks
│   ├── stores/taskStore.ts      # Zustand task cache
│   ├── services/                # REST API clients
│   ├── config/api.ts            # API_BASE_URL, SOCKET_URL, endpoints
│   ├── contexts/AuthContext.tsx
│   ├── scripts/
│   │   ├── start-with-backend.js  # npm run dev (API + Expo)
│   │   └── run-backend.js
│   └── backend/                 # Authoritative API server
│       ├── server.js
│       ├── routes/              # Legacy routes (mobile uses these)
│       ├── src/modules/         # Domain layer (partial migration)
│       ├── src/realtime/        # Socket.IO
│       ├── src/infra/           # Queue, cache, metrics
│       └── db/                  # init.js, migrations
│
└── worker/                      # Worker Expo app (no separate prod API)
    ├── app/
    │   ├── (auth)/              # Login, signup
    │   ├── (tabs)/              # Home, Tasks, Upload, Map, Chat
    │   └── task-detail.tsx
    ├── hooks/                   # useWorkerTasksScreen, useTaskDetail, ...
    ├── stores/taskStore.ts
    ├── services/api.ts          # API facade
    ├── constants/config.ts      # API URL + LAN inference
    └── scripts/start-with-backend.js  # Spawns Farm-supervisor backend
```

---

## 3. Tech stack

### 3.1 Farm Supervisor app (frontend)

| Category | Technology | Version |
|----------|------------|---------|
| **Framework** | Expo | ~54.0.33 |
| **UI runtime** | React | 19.1.0 |
| **Mobile** | React Native | 0.81.5 |
| **Routing** | expo-router | ~6.0.23 |
| **Navigation** | @react-navigation/native, bottom-tabs | ^7.x |
| **Language** | TypeScript | ~5.9.2 |
| **State** | Zustand | ^5.0.12 |
| **Auth storage** | expo-secure-store, @react-native-async-storage | — |
| **Networking** | fetch (native), socket.io-client | ^4.7.0 |
| **AI streaming** | @microsoft/fetch-event-source | ^2.0.1 |
| **Animations** | react-native-reanimated, gesture-handler | ~4.1 / ~2.28 |
| **Media / location** | expo-image-picker, expo-location, expo-image | — |
| **Build** | EAS (Android preview APK) | eas.json |

**Key screens:** Dashboard, Tasks, Workers, Assets, Areas, Profile, Create Task, AI Chat, Reports.

**Pattern:** Screen (layout) → Hook (logic) → Service (API) → Zustand store (cache) + AuthContext.

---

### 3.2 Worker app (frontend)

| Category | Technology | Version |
|----------|------------|---------|
| **Framework** | Expo | ~54.0.33 |
| **UI runtime** | React | ^19.1.0 |
| **Mobile** | React Native | ^0.81.5 |
| **Routing** | expo-router | ~6.0.23 |
| **Navigation** | @react-navigation/native, bottom-tabs | ^7.x |
| **Language** | TypeScript | ~5.9.2 |
| **State** | Zustand | ^5.0.12 |
| **Auth storage** | expo-secure-store, AsyncStorage | — |
| **Networking** | fetch via apiClient, socket.io-client | ^4.8.3 |
| **Maps** | react-native-maps | 1.20.1 |
| **File / media** | expo-file-system, expo-image-picker, expo-media-library | — |
| **Location** | expo-location | ~19.0.8 |
| **Animations** | react-native-reanimated, gesture-handler | ~4.1 / ~2.28 |
| **Build** | EAS (Android preview APK) | eas.json |

**Key screens:** Home (dashboard), Tasks, Upload (photos), Map, AI Chat, Task Detail.

**Pattern:** Same as supervisor — hooks orchestrate store + REST + realtime; screens stay thin.

**Worker-specific:** Photo upload flow (camera/GPS/AI verify), task status workflow chaining (`Pending → In Progress → Completed`), local photo/notes storage.

---

### 3.3 Shared backend (Farm-supervisor/backend)

| Category | Technology | Version |
|----------|------------|---------|
| **Runtime** | Node.js | — |
| **HTTP server** | Express | ^4.22.1 |
| **Database** | PostgreSQL (pg driver) | ^8.11.3 |
| **Auth** | jsonwebtoken | ^9.0.3 |
| **Realtime** | socket.io | ^4.8.1 |
| **Redis (optional)** | redis, @socket.io/redis-adapter | ^5.12 / ^8.3 |
| **Rate limiting** | express-rate-limit | ^8.4.1 |
| **Logging** | winston | ^3.19.0 |
| **AI** | openai | ^6.16.0 |
| **Image processing** | sharp | ^0.34.5 |
| **CDN** | cloudinary | ^2.10.0 |
| **Dev** | nodemon, artillery | — |

**Port:** `3001` (default)  
**Database name:** `farm_supervisor`  
**Env:** `.env` in `Farm-supervisor/backend/` (not committed; see `.gitignore`)

---

### 3.4 Side-by-side comparison

| Aspect | Farm Supervisor | Worker |
|--------|-----------------|--------|
| Expo SDK | 54 | 54 |
| React / RN | 19.1 / 0.81 | 19.1 / 0.81 |
| Router | expo-router 6 | expo-router 6 |
| State | Zustand + AuthContext | Zustand + AuthContext |
| Realtime hook | `useSupervisorTaskRealtime` | `useRealtimeTasks` |
| Metro port (dev) | 8082 | 8081 |
| Backend used | Shared :3001 | Shared :3001 |
| Login role | `supervisor` | `worker` |
| Unique features | Task creation, worker recommendations, dashboard, areas/assets CRUD | Photo upload, GPS, map, task completion workflow |

---

## 4. Runtime & dev topology

### Start commands

| Goal | Command | Directory |
|------|---------|-----------|
| Supervisor (API + Expo) | `npm run dev` | `Farm-supervisor/` |
| Worker (API + Expo) | `npm run dev` | `worker/` |
| API only | `npm run backend` | `Farm-supervisor/` |
| From repo root | `npm run farm` / `npm run worker` | `project-root/` |

### Ports

| Process | Port |
|---------|------|
| Shared API | **3001** |
| Supervisor Metro | **8082** |
| Worker Metro | **8081** |
| Worker stub server (isolated, not normal dev) | 3010 |

### Device connectivity

- Physical devices reach the API via **LAN IP** (e.g. `http://10.x.x.x:3001/api`).
- Both apps infer the host from Expo's `hostUri` / `debuggerHost`.
- Override with env: `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SOCKET_URL`.
- Windows Firewall must allow inbound TCP **3001** for phone access.

### Default seed accounts

| Role | Username | Password |
|------|----------|----------|
| Supervisor | `supervisor` | `password123` |
| Worker | `rahim`, `bashar`, `shakib`, `mahmudullah` | `password123` |

Created by `npm run db:init` in `Farm-supervisor/backend/`.

---

## 5. Frontend architecture

### 5.1 Layer diagram

```
┌─────────────────────────────────────────────────────────┐
│  app/(tabs)/*.tsx  —  Screens (layout + composition)    │
└───────────────────────────┬─────────────────────────────┘
                            │
┌───────────────────────────▼─────────────────────────────┐
│  hooks/*  —  useSupervisorTasksScreen, useTaskDetail,   │
│              usePhotoUploadFlow, useRealtimeTasks, ...  │
└───────────────────────────┬─────────────────────────────┘
                            │
        ┌───────────────────┼───────────────────┐
        ▼                   ▼                   ▼
┌───────────────┐   ┌───────────────┐   ┌───────────────┐
│ Zustand       │   │ AuthContext   │   │ services/*    │
│ taskStore     │   │ JWT + user    │   │ REST clients  │
└───────────────┘   └───────────────┘   └───────┬───────┘
                                                │
                                                ▼
                                        Backend :3001
```

### 5.2 Supervisor — main modules

| Module | Path | Purpose |
|--------|------|---------|
| Tasks tab | `app/(tabs)/tasks.tsx` | List, filter, create tasks |
| Task hooks | `hooks/useSupervisorTasksScreen.ts` | Orchestrates store + data + realtime |
| Task store | `stores/taskStore.ts` | Cached tasks, optimistic updates |
| Task services | `services/taskService.ts` | CRUD, workers, areas, assets |
| Realtime | `hooks/useSupervisorTaskRealtime.ts` | Socket → taskStore |
| Auth | `contexts/AuthContext.tsx`, `services/authService.ts` | Login, signup, profile |
| API config | `config/api.ts` | Base URL, endpoints |

### 5.3 Worker — main modules

| Module | Path | Purpose |
|--------|------|---------|
| Tasks tab | `app/(tabs)/tasks.tsx` | Assigned task list |
| Task detail | `app/task-detail.tsx` + `hooks/useTaskDetail.ts` | Status, progress, notes, photos |
| Upload | `app/(tabs)/upload.tsx` + `hooks/usePhotoUploadFlow.ts` | Camera, GPS, AI, upload |
| Task store | `stores/taskStore.ts` | Same pattern as supervisor |
| API facade | `services/api.ts` | jobsAPI, photosAPI, aiAPI, ... |
| HTTP client | `services/http/apiClient.ts` | fetch wrapper, timeouts, retries |
| Realtime | `hooks/useRealtimeTasks.ts` | join-worker room |
| API config | `constants/config.ts` | Base URL + LAN inference |

### 5.4 Zustand note (important)

Array selectors like `selectTasks` return a **new array reference** each call. With Zustand v5, wrap usage in `useShallow`:

```typescript
const tasks = useTaskStore(useShallow(selectTasks));
```

Without this, React can hit "Maximum update depth exceeded".

---

## 6. Backend architecture

### 6.1 Request pipeline

```
HTTP Request
  → CORS
  → express.json (10mb)
  → apiRateLimit
  → requestContext
  → requestTimeout
  → requestLogger
  → Routes (legacy /api/* or domain /api/domain/*)
  → requireAuth / requireRole (where applied)
  → Handler → Service → Repository → PostgreSQL
  → errorHandler
```

**Entry:** `Farm-supervisor/backend/server.js`

### 6.2 Dual route layers (migration in progress)

| Layer | Mount | Status |
|-------|-------|--------|
| **Legacy routes** | `/api/tasks`, `/api/auth`, `/api/dashboard`, ... | **Used by mobile apps today** |
| **Domain modules** | `/api/domain/tasks`, `/api/domain/ai`, ... | Partial; v2 behind feature flags |

Legacy route files: `backend/routes/tasks.js`, `auth.js`, `dashboard.js`, `workers.js`, `areas.js`, `assets.js`, `ai-chat.js`, `recommend-workers.js`.

Domain modules: `backend/src/modules/tasks/`, `ai/`, `workers/`, `auth/`, `areas/`, `assets/`.

### 6.3 Infrastructure modules

| Module | Path | Purpose |
|--------|------|---------|
| Queue | `src/infra/queue/` | BullMQ + Redis or in-process jobs |
| Cache | `src/infra/cache/` | Redis or in-memory |
| Metrics | `src/infra/monitoring/` | Health, metrics, alerts |
| AI | `src/modules/ai/` | OpenAI chat + photo analysis |
| Photo worker | `src/modules/tasks/photo-processing.worker.js` | sharp → Cloudinary → AI |
| Outbox | `src/modules/tasks/outbox.dispatcher.js` | Reliable Socket.IO delivery |
| Realtime | `src/realtime/socket.js`, `event-emitter.js` | WebSocket rooms |

---

## 7. Database model

**Init script:** `Farm-supervisor/backend/db/init.js`  
**Database:** `farm_supervisor`

### Core tables

| Table | Purpose |
|-------|---------|
| `users` | Identity; role = worker \| supervisor |
| `workers` | Worker profile (1:1 with worker user) |
| `supervisors` | Supervisor profile (1:1 with supervisor user) |
| `areas` | Farm areas / blocks |
| `assets` | Equipment / resources |
| `tasks` | Assignments (status, priority, assignee, area, asset) |
| `task_photos` | Proof images + processing status |
| `task_status_history` | Audit trail of status changes |
| `background_jobs` | Async job tracking |
| `ai_insights` | Stored AI analysis |
| `ai_chat_memory` | Chat session history |
| `outbox_events` | Transactional outbox for realtime |
| `worker_task_type_performance` | Recommendation scoring |
| `worker_recommendation_events` | Recommendation feedback |

### Enums

- **task_status:** Pending, In Progress, Completed, Cancelled
- **task_priority:** Low, Medium, High

---

## 8. Task lifecycle

Backend enforces a **linear workflow** (app + DB trigger):

```
Pending  ──►  In Progress  ──►  Completed
```

- **Cannot skip** Pending → Completed directly.
- Worker app chains transitions in `useTaskDetail.ts` via `buildTransitionChain()`.
- Status updates require `workerId` in PATCH body; only the **assigned worker** may update.

**Cancelled** exists in the DB enum but is not in the active app transition map.

---

## 9. Realtime architecture

### Socket.IO

- **Path:** `/socket.io`
- **Auth:** JWT in `handshake.auth.token`
- **Rooms:** `supervisor:{id}`, `worker:{id}`, `farm:{id}`

### Events

| Event | Direction | Apps |
|-------|-----------|------|
| `taskCreated`, `taskUpdated` | Server → client | Supervisor |
| `newWork`, `taskUpdated` | Server → client | Worker |
| `jobAssigned`, `jobUpdated` | Server → client | Both |
| `photoUploaded`, `aiInsightReady` | Server → client | Worker (partial UI) |
| `joinSupervisor`, `join-worker` | Client → server | Join rooms |

### Fallback

- Supervisor: polls tasks every 12s when socket disconnected.
- Worker: REST refresh on focus + 30s interval.

### Scale (optional)

Set `REDIS_URL` for Redis Socket.IO adapter and BullMQ queues.

---

## 10. Photo & AI pipeline

```
Worker app
  → POST /api/tasks/:id/photos (JSON base64)
  → Insert task_photos (queued)
  → Enqueue photo.process job
  → sharp compress
  → Cloudinary upload (or mock)
  → AI analysis (OpenAI)
  → Update DB + Socket photoUploaded / aiInsightReady
```

**Local persistence (worker):** `worker/utils/photoStorage.ts` — notes, progress, offline submissions.

**AI chat (supervisor):** `POST /api/ai-chat` with SSE streaming.

---

## 11. Authentication

| Step | Detail |
|------|--------|
| Login | `POST /api/auth/login` with `username`, `password`, `role` |
| Token | JWT (default 7d), stored in SecureStore (native) / localStorage (web) |
| API calls | `Authorization: Bearer <token>` |
| Socket | Same token in `auth: { token }` |
| Roles | `supervisor`, `worker` — must match account role |
| Password | SHA-256 default; optional scrypt via `USE_SCRYPT_HASH=true` |

Supervisor app sends `role: 'supervisor'`; worker app sends `role: 'worker'`.

---

## 12. API surface (summary)

Base URL: `http://<host>:3001/api`

| Area | Endpoints |
|------|-----------|
| Auth | `POST /auth/login`, `/auth/signup`, `/auth/logout`, `GET /auth/profile` |
| Tasks | `GET/POST /tasks`, `GET/PUT/DELETE /tasks/:id`, `PATCH /tasks/:id/status`, `POST /tasks/:id/photos` |
| Workers | `GET /workers`, `GET /users?role=worker`, recommend-workers routes |
| Dashboard | `GET /dashboard`, `/dashboard/weather`, `/dashboard/overview`, ... |
| Areas / Assets | CRUD under `/areas`, `/assets` |
| AI | `POST /ai-chat`, `/ai-chat/stream`; domain `POST /domain/ai/query` |
| Health | `GET /health`, `/api/health`, `/ready`, `/api/metrics` |

Full route definitions: `Farm-supervisor/backend/routes/` and `backend/src/modules/*/`.

---

## 13. Data flow cheat sheet

| User action | Frontend | API | Side effects |
|-------------|----------|-----|--------------|
| Supervisor login | `authService.login` | `POST /auth/login` | JWT stored |
| Create task | `useCreateTaskForm` | `POST /tasks` | Socket taskCreated |
| Worker login | `loginWithBackend` | `POST /auth/login` | JWT + user id |
| List worker tasks | `fetchTasksSafe` | `GET /tasks?workerId=` | Zustand cache |
| Complete task | `useTaskDetail` | `PATCH /tasks/:id/status` (×2 if from Pending) | History + socket |
| Upload photo | `usePhotoUploadFlow` | `POST /tasks/:id/photos` | Queue → CDN → AI |
| Dashboard weather | `dashboardService` | `GET /dashboard/weather` | Optional Open-Meteo |

---

## 14. Optimization matrix

### P0 — Reliability / dev experience

| Issue | Recommendation |
|-------|----------------|
| Backend lifecycle in dev scripts | Unified health-check; single process owner; restart on crash |
| LAN API URL / IP changes | Commit `.env.example`; document firewall rule for port 3001 |
| Dual route layers (legacy vs domain) | Complete migration to `src/modules/*` |
| Status updates require body `workerId` | Prefer JWT `sub` on backend |

### P1 — Performance

| Issue | Recommendation |
|-------|----------------|
| Duplicate task fetches (useEffect + useFocusEffect) | Single load trigger on supervisor tasks screen |
| Large screen files (worker index, task-detail) | Continue hook extraction |
| Task store cooldown (1.5s) | Tune per screen; separate list vs detail cache |
| Socket disconnect fallback | Align polling intervals between apps |

### P2 — Maintainability

| Issue | Recommendation |
|-------|----------------|
| Worker `context/` vs `contexts/` shim | Remove duplicate |
| Mock data in production paths | Gate behind `__DEV__` only |
| Worker stub server :3010 | Remove or document as test-only |
| Password hashing | Use scrypt/bcrypt in production |
| Cancelled status unused | Align product rules with DB enum |

### P3 — Scale & observability

| Capability | Next step |
|------------|-----------|
| Metrics (`/api/metrics`) | Wire to monitoring dashboard |
| Outbox backlog | Alert on `outbox_events` growth |
| E2E smoke test | Add to CI (`backend/scripts/e2e-smoke-test.js`) |
| Feature flags | Use for v2 API rollout |
| Redis | Enable for multi-instance Socket.IO + queues |

---

## Appendix A — File index (quick reference)

### Supervisor frontend
- `Farm-supervisor/app/_layout.tsx` — root layout, auth gate
- `Farm-supervisor/config/api.ts` — API configuration
- `Farm-supervisor/stores/taskStore.ts` — task state
- `Farm-supervisor/contexts/AuthContext.tsx` — authentication

### Worker frontend
- `worker/app/_layout.tsx` — root layout
- `worker/constants/config.ts` — API configuration
- `worker/stores/taskStore.ts` — task state
- `worker/hooks/useTaskDetail.ts` — task detail + status workflow
- `worker/services/api.ts` — API facade

### Backend
- `Farm-supervisor/backend/server.js` — server entry
- `Farm-supervisor/backend/routes/tasks.js` — task routes + STATUS_FLOW
- `Farm-supervisor/backend/db/init.js` — schema + seeds
- `Farm-supervisor/backend/src/realtime/socket.js` — Socket.IO

---

## Appendix B — External services

| Service | Env variable | Used for |
|---------|--------------|----------|
| PostgreSQL | `DATABASE_URL` or `DB_*` | All data |
| OpenAI | `OPENAI_API_KEY` | AI chat, photo analysis |
| Cloudinary | Cloudinary config | Photo CDN |
| Redis | `REDIS_URL` | Queue, cache, socket adapter (optional) |
| Open-Meteo | (public API) | Weather fallback |

---

*Generated for architecture review and optimization planning.*
