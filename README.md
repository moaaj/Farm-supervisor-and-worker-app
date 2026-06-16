# Farm platform — developer handover

**Repository:** [github.com/moaaj/Farm-supervisor-and-worker-app](https://github.com/moaaj/Farm-supervisor-and-worker-app)

Monorepo with **Farm Supervisor** (office app + **main API**), **Worker** (field app), and root npm scripts to run either stack quickly.

| Document | Purpose |
|----------|---------|
| [DEMO.md](./DEMO.md) | **Tomorrow's web demo** — start commands, logins, walkthrough |
| [PROJECT_STRUCTURE.md](./PROJECT_STRUCTURE.md) | Folder layout, ports, how apps connect |
| [API_DOCUMENTATION.md](./API_DOCUMENTATION.md) | REST + Socket.IO, examples, workflows |

---

## Prerequisites

- **Node.js** (LTS recommended) and npm  
- **PostgreSQL** running locally (default DB name `farm_supervisor`)  
- (Optional) **Redis** — enables Socket.IO Redis adapter when `REDIS_URL` is set  

---

## Environment variables

### Farm Supervisor backend (`Farm-supervisor/backend/`)

Create **`Farm-supervisor/backend/.env`** (never commit secrets). Typical keys:

| Variable | Purpose |
|----------|---------|
| `PORT` | HTTP port (default **3001**) |
| `HOST` | Bind address (default `0.0.0.0`) |
| `JWT_SECRET` | JWT signing secret (**required in production**) |
| `JWT_EXPIRES_IN` | Token lifetime (default `7d`) |
| `DATABASE_URL` | **Or** use `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` |
| `DB_SSL` | `true` when connecting to managed TLS DB |
| `CORS_ORIGIN` or `CORS_ORIGINS` | Comma-separated allowed web origins |
| `REDIS_URL` | Optional; multi-instance Socket.IO |
| `OPENAI_API_KEY` | AI chat / vision features |
| `FARM_DEFAULT_LAT`, `FARM_DEFAULT_LON` | Dashboard weather defaults |
| `DEFAULT_FARM_ID` | Farm scope in JWT / rooms |

See `backend/db/config.js` and `backend/server.js` for full behaviour.

### Farm Supervisor & Worker **Expo** apps

| Variable | Purpose |
|----------|---------|
| `EXPO_PUBLIC_API_URL` | REST root ending with `/api`, e.g. `http://192.168.1.10:3001/api` |
| `EXPO_PUBLIC_SOCKET_URL` | Socket.IO origin **without** `/api`, e.g. `http://192.168.1.10:3001` |

On a **physical device**, `127.0.0.1` points to the phone — use your PC’s LAN IP and open the firewall for port **3001**.

---

## Run locally

### Option A — from repository root

```bash
npm install
npm run farm          # Supervisor Expo (:8082) + starts API :3001 if not running
npm run farm:api      # API only (Farm-supervisor backend)
npm run worker        # Worker Expo + starts same Farm-supervisor API
```

### Option B — per package

**API (authoritative):**

```bash
cd Farm-supervisor
npm install
npm run backend       # or: npm run start:backend
```

**Supervisor app:**

```bash
cd Farm-supervisor
npm run dev           # Expo + ensures backend on 3001
# or Expo only: npm run expo:only
```

**Worker app:**

```bash
cd worker
npm install
npm start             # Uses start-with-backend → lifts Farm-supervisor API
```

**Database schema / migrations** — both apps share one PostgreSQL database (`farm_supervisor`). The Worker Expo app does **not** have its own DB; it calls **Farm-supervisor/backend** on port **3001**. Run migrations from either location:

From `Farm-supervisor/backend/`:

```bash
npm run db:init                  # fresh database only
npm run db:migrate:indexes       # performance indexes
npm run db:migrate:constraints   # CHECK constraints + remaining indexes
```

Equivalent commands from `worker/backend/` (thin runner, same scripts):

```bash
npm run db:verify                # test pool connection
npm run db:migrate:indexes
npm run db:migrate:constraints
```

Run the two `db:migrate:*` scripts on existing databases after pulling backend changes.

---

## Default ports

| Process | Port |
|---------|------|
| Farm Supervisor API | **3001** |
| Farm Supervisor Expo (dev script) | **8082** |
| Worker Expo | CLI default (often **8081**) |
| Worker-only stub (`worker/server.js`) | **3010** — **not** used in normal integrated demo |

---

## Authentication flow (high level)

1. Client **`POST /api/auth/login`** with username + password (+ optional `role`).  
2. Server returns **JWT** + user profile.  
3. Client stores token (SecureStore / AsyncStorage / web storage per app).  
4. REST calls send **`Authorization: Bearer <token>`**.  
5. Socket.IO handshake sends the same token → server joins role/user rooms.  

**Worker app** maps API `user` fields into its local `User` type (`contexts/AuthContext.tsx`). Backend uses camelCase such as `fullName`, `employeeCode`; the app tolerates missing `name` / `employee_id` with fallbacks.

---

## Task & proof flow (integrated demo)

1. **Supervisor** creates and assigns a task to a worker user id (`API_DOCUMENTATION.md`).  
2. **Worker** logs in with that worker account → lists **`GET /api/tasks?workerId=<id>`**.  
3. Worker advances status via **`PATCH /api/tasks/:id/status`**.  
4. Worker submits proof via **`POST /api/tasks/:id/photos`** (JSON + base64 `imageUri`) — **align Worker UI/service if still calling `/photos/upload`**.  
5. Supervisor sees updates via REST refresh and/or Socket events.

---

## Deployment & testing notes

- **Single backend:** Deploy **`Farm-supervisor/backend`** once; point **both** Expo apps at the same `EXPO_PUBLIC_*` URLs.  
- **HTTPS + CORS:** Production must use HTTPS; set `CORS_ORIGINS` to your web and Expo origins.  
- **Health checks:** Use `GET /health` or `/api/health` for load balancers; `/ready` for DB-dependent rollout gates.  
- **API smoke test** (backend running on :3001): `cd Farm-supervisor/backend && npm run test:e2e`  
- **Worker stub:** `worker/server.js` is for **isolated** demos only — do not point production Worker builds at port **3010**.  
- **EAS builds:** Both apps include `eas.json` / scripts such as `build:apk` — configure env vars in EAS secrets for production API URLs.

---

## Support map

| Question | Where to look |
|----------|----------------|
| Route list & examples | [API_DOCUMENTATION.md](./API_DOCUMENTATION.md) |
| Folders & ports | [PROJECT_STRUCTURE.md](./PROJECT_STRUCTURE.md) |
| Task + queue + photos | `Farm-supervisor/backend/routes/tasks.js`, `src/modules/tasks/` |
| Realtime | `Farm-supervisor/backend/src/realtime/` |
| Worker client HTTP | `worker/services/http/apiClient.ts`, `worker/services/api.ts` |

---
