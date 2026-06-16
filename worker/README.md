# Worker app (Expo)

Field worker client for the farm platform. In production it talks to **Farm-supervisor/backend** (`EXPO_PUBLIC_API_URL`, port **3001**) — not `worker/server.js` (port 3010 stub).

## Database

The Worker app has **no separate database**. All persistence goes through the shared **`farm_supervisor`** PostgreSQL database owned by Farm-supervisor/backend.

`worker/backend/` is a thin utility package (pool config, connection verify, migration runner). Use it only for local DB ops — not as the production API.

```bash
cd worker/backend
npm install
npm run db:verify                # test connection to farm_supervisor
npm run db:migrate:indexes       # delegates to Farm-supervisor/backend migrations
npm run db:migrate:constraints
```

Schema init: run `npm run db:init` from `Farm-supervisor/backend/` (or the equivalent script in `worker/backend/`).

## Get started

```bash
cd worker
npm install
npm start             # starts Expo + Farm-supervisor API via start-with-backend.js
```

Set `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_SOCKET_URL` to your machine's LAN IP when testing on a physical device.

## Proof upload

Work photos use **`POST /api/tasks/:id/photos`** with JSON `{ imageUri: "data:image/...;base64,..." }`. See `services/api.ts` (`photosAPI.upload`).

## Realtime

Socket.IO connects when a worker is logged in (`hooks/useRealtimeTasks.ts`). Use the same socket origin as the supervisor app (host without `/api`).
