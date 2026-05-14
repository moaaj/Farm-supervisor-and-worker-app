# Project structure — technical handover

This repository contains **two Expo (React Native) applications** and **one primary production API** (Farm Supervisor backend). A **minimal worker stub server** exists only for isolated demos.

```
project-root/
├── Farm-supervisor/          # Supervisor app + main backend (authoritative API)
├── worker/                   # Field worker app (Expo)
├── package.json              # Root shortcuts: farm, farm:api, worker, worker:api
├── README.md                 # Quick start & handover index
├── API_DOCUMENTATION.md      # REST + realtime reference
└── PROJECT_STRUCTURE.md      # This file
```

---

## Farm Supervisor (`Farm-supervisor/`)

**Role:** Supervisor / plantation office — tasks, workers, areas, assets, dashboard, AI chat.

| Area | Path | Notes |
|------|------|--------|
| **Expo Router screens** | `app/` | File-based routing: auth, tab shell, stacks |
| **Tab home** | `app/(tabs)/index.tsx` | Dashboard entry |
| **Operations** | `app/(tabs)/tasks.tsx`, `areas.tsx`, `workers.tsx`, `assets.tsx` | Core CRUD UX |
| **Auth** | `app/login.tsx`, `app/signup.tsx` | Supervisor login / registration |
| **Task lifecycle** | `app/create-task.tsx`, `app/task-details.tsx` | Create, inspect, assign context |
| **Hierarchy** | `app/blocks.tsx`, `create-block.tsx`, `trees.tsx`, `add-tree.tsx` | Area → block → tree |
| **AI** | `app/ai-chat.tsx`, `app/ai-recommendations.tsx` | Chat + recommendations |
| **Layout & guards** | `app/_layout.tsx`, `app/(tabs)/_layout.tsx` | Navigation, auth redirect |
| **API config** | `config/api.ts` | `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SOCKET_URL`, endpoint paths |
| **Auth state** | `contexts/AuthContext.tsx` | Token + user persistence |
| **HTTP / state** | `services/*.ts`, `stores/taskStore.ts` | Tasks, workers, dashboard, AI |
| **Hooks** | `hooks/` | e.g. `use-dashboard-weather.ts`, responsive layout |
| **Components** | `components/` | Shared UI, AI widgets |
| **Utils** | `utils/storage.ts` | Secure token + user storage |
| **Dev orchestration** | `scripts/start-with-backend.js` | Starts Expo (port **8082**) if backend not already on **3001** |
| **Backend only** | `scripts/run-backend.js` | Runs `backend/server.js` |
| **Production API** | `backend/` | Express app, `routes/`, `src/modules/`, `db/`, `src/realtime/` |

**Backend layout (`Farm-supervisor/backend/`):**

| Path | Purpose |
|------|---------|
| `server.js` | Express + HTTP server, mounts versioned API, health, metrics, Socket.IO |
| `src/api/versioning.js` | Mounts `/api`, `/api/v1`, `/api/v2` with same route set (v2 can diverge via flags) |
| `routes/` | Legacy-style routers: `auth`, `tasks`, `users`, `workers`, `areas`, `assets`, `dashboard`, `ai-chat`, `recommend-workers` |
| `src/modules/*/tasks.route.js`, etc. | Cleaner domain endpoints under `/domain/...` |
| `db/config.js`, `db/init.js`, `db/migrations/` | PostgreSQL pool and schema |
| `src/realtime/socket.js`, `event-emitter.js` | Socket.IO auth, rooms, outbound events |
| `src/middleware/` | CORS, logging, timeouts, errors, feature flags |
| `src/infra/` | Queue, cache, metrics, logging, resilience |

---

## Worker app (`worker/`)

**Role:** Field worker — assigned jobs, status updates, work proof (photo) flow, map, chat UI.

| Area | Path | Notes |
|------|------|--------|
| **Auth stack** | `app/(auth)/` | Login (`index.tsx`), signup |
| **Main tabs** | `app/(tabs)/` | Home, tasks, **upload** (proof), map, chat |
| **Task detail** | `app/task-detail.tsx` | Single job view / actions |
| **Layouts** | `app/_layout.tsx`, `app/(auth)/_layout.tsx`, `app/(tabs)/_layout.tsx` | Routing + tabs |
| **Config** | `constants/config.ts` | Defaults to **same API as supervisor** (`127.0.0.1:3001/api`) |
| **HTTP client** | `services/http/apiClient.ts` | JSON + Bearer; retries on GET for transient errors |
| **API surface** | `services/api.ts` | Tasks, jobs, photos, AI, chatbot — **some paths are aspirational** vs main backend (see `API_DOCUMENTATION.md`) |
| **Login** | `services/auth/authService.ts` | `POST /auth/login` with `role: worker` |
| **Auth context** | `contexts/AuthContext.tsx` | Maps API user into app `User` model |
| **Realtime** | `services/socketClient.ts`, `hooks/useRealtimeTasks.ts` | Socket.IO, `newWork` / `taskUpdated` |
| **Dev script** | `scripts/start-with-backend.js` | Starts **Farm-supervisor** backend, then Expo |

**Worker-only stub (`worker/server.js`):**

- Optional **port 3010** demo API + Socket.IO (not the real schema).
- **Do not** confuse with production; real integration targets **Farm-supervisor/backend** on **3001**.

**Worker DB utilities (`worker/backend/`):**

- Small **pg** scripts (`db:init`, `db:seed`) for local experiments; **not** required for the standard demo path when using the main backend.

---

## How the pieces connect

```text
┌─────────────────────┐     REST + WS      ┌──────────────────────────────┐
│  Farm-supervisor    │ ◄──────────────────► │  Farm-supervisor/backend    │
│  (Expo, :8082)      │   :3001 /api       │  (Express + PG + Socket.IO)  │
└─────────────────────┘                    └──────────────────────────────┘
         │                                            ▲
         │                                            │
         │         same API + Socket URL              │
         ▼                                            │
┌─────────────────────┐                               │
│  worker             │ ──────────────────────────────┘
│  (Expo)             │
└─────────────────────┘
```

---

## Ports (local defaults)

| Service | Port |
|---------|------|
| Farm Supervisor API | **3001** |
| Farm Supervisor Expo (dev script) | **8082** |
| Worker Expo (default `expo start`) | **8081** (or CLI default) |
| Worker stub `server.js` | **3010** (only if run explicitly) |

---

## Documentation map

| File | Contents |
|------|----------|
| `README.md` | Setup, env vars, run commands, deployment/testing notes |
| `API_DOCUMENTATION.md` | Endpoints, examples, auth, task workflow, proof upload |
| `PROJECT_STRUCTURE.md` | Folder map (this document) |
