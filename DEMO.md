# Web demo — quick start

Use **two browser windows** (supervisor + worker) against one API on port **3001**.

## 1. Start API

```powershell
cd Farm-supervisor\backend
node server.js
```

Check: http://127.0.0.1:3001/api/health

## 2. Start Supervisor web (port 8082)

```powershell
cd Farm-supervisor
npm run web:demo
```

Open: **http://localhost:8082**

## 3. Start Worker web (port 8083)

Do **not** use `npm run web` in `worker` (it starts a second backend). Use:

```powershell
cd worker
npm run web:demo
```

Open: **http://localhost:8083**

## Logins (seed data)

| Role | Username | Password |
|------|----------|----------|
| Supervisor | `supervisor` | `password123` |
| Worker | `rahim` | `password123` |

Other workers: `bashar`, `shakib`, `mahmudullah` — same password.

## 2-minute walkthrough

1. Supervisor → login → dashboard and tabs load.
2. **Tasks** → list loads; open create task or workers briefly.
3. Worker (second window) → `rahim` login → **Tasks** shows assignments.
4. **Upload** tab → use **gallery/file** on web (camera often unavailable in browser).

## Web limitations

- Use image picker, not camera, on web.
- First bundle may take 1–2 minutes.
- Maps/GPS may be limited in the browser.

## API smoke test (optional)

```powershell
cd Farm-supervisor\backend
npm run test:e2e
```
