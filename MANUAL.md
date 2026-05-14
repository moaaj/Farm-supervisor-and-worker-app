# Farm Management System — User Manual

This manual explains how to use the **Farm Management System** (Supervisor + Worker) and how the backend services work in day-to-day operations.

---

## 1) System Overview

- **Supervisor side**: Create tasks, assign workers, monitor progress, view uploads, and use AI recommendations/insights.
- **Worker side**: View assigned tasks, submit photo proof with optional GPS status, and sync work updates.
- **Backend (cloud/local)**: Provides REST APIs + real-time updates (Socket.IO).

---

## 2) Access & Accounts

### Supervisor login

- If your backend is running, the Supervisor authentication endpoints are under:
  - `POST /api/supervisor/signup`
  - `POST /api/supervisor/login`

Use the login/signup screen in the Supervisor UI. If you don’t know credentials, ask your admin/supervisor.

### Worker login

- Worker authentication endpoint:
  - `POST /api/workers/login`

Workers sign in using the Worker UI. If you don’t know credentials, ask your admin/supervisor.

---

## 3) Supervisor Guide (Day-to-day)

### A) Dashboard

The dashboard shows farm operational overview (tasks, workers, assets, areas) and may include **AI insights** if enabled.

### B) Tasks

You can:
- **Create a task**: set title, description, area, priority, and (optionally) asset.
- **Assign a worker**: select a worker to handle the task.
- **Track status**: Pending → In Progress → Completed.

### C) AI Recommended Workers (Tasks page)

The system can recommend workers based on:
- Worker performance stats (e.g., tasks completed, workload)
- Task type/subtype context

You’ll see:
- **Ranked worker list**
- A short **AI recommendation per worker** (why this worker fits the task)

### D) Viewing photo uploads for a task

When a worker submits a photo, it’s saved to the backend under the task and can be listed via:
- `GET /api/tasks/:id/photos`

This is what the Supervisor UI uses to show proof of work per task.

---

## 4) Worker Guide (Day-to-day)

### A) See your assigned tasks

After login, the Worker UI shows tasks assigned to your worker account.

### B) Submit work proof (photo)

Typical workflow:
- Select a task
- Choose a photo (camera/gallery)
- Add an optional caption
- Submit

The Worker UI also shows **GPS status** when available.

### C) GPS status (what it means)

- **Valid (Xm)**: the system received a GPS reading and considered it valid for demo/verification purposes.
- **Invalid (Xm)**: the system received a GPS reading but it wasn’t accepted by verification rules (if enabled).

> Note: GPS verification logic can be “demo” or “production” depending on configuration.

---

## 5) AI Features (What’s included)

### A) AI Insights

Supervisor dashboard can request AI-generated insights from farm data:
- `POST /api/ai-chat/insights`

### B) AI Worker Recommendations

Task page can request AI-ranked worker recommendations:
- `GET /api/tasks/workers/recommend`

### C) Image analysis (optional)

Backend supports image analysis endpoint:
- `POST /api/ai-chat/analyze-image`

Whether it’s used depends on the Worker submission flow configuration.

---

## 6) Real-time Updates (Socket.IO)

The backend includes a Socket.IO server so both sides can get near-instant updates.

- Worker joins a room like `worker-{WORKER_ID}` and receives events such as `newWork`.
- Supervisor can join supervisor channel and refresh on assignment events.

This reduces manual refreshing and keeps tasks in sync.

---

## 7) Setup Notes (Local vs Cloud)

### A) Local run (development)

Supervisor repo can start backend + UI together using:
- `npm start` from `Farm-supervisor/`

Backend typically runs on:
- `http://localhost:3001/api`

### B) Cloud run (production)

For production, you must ensure the Worker side points to your deployed backend.

- Update `worker/constants/config.ts`:

```ts
export const API_BASE_URL = 'https://YOUR-DOMAIN/api';
```

Then rebuild and distribute the Worker APK again.

---

## 8) Common Troubleshooting

### “Can’t connect to server”

- Ensure backend is running and reachable.
- For real devices, don’t use `localhost`; use your server domain/IP.

### Photo upload not appearing in Supervisor

- Confirm Worker can reach backend.
- Check `GET /api/tasks/:id/photos` returns the uploaded photo list.

### GPS shows “fetching” or fails

- Make sure location permission is granted.
- Ensure device GPS is enabled.

---

## 9) Support / Maintenance Checklist

- Confirm backend is online
- Confirm database mode (optional) or mock mode is expected
- Confirm environment variables (e.g., OpenAI key if AI is enabled)
- Confirm Worker API base URL points to the correct backend

