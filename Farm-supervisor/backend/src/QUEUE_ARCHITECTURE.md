# Background Queue Architecture (BullMQ + Redis)

## Goals

- Keep API latency low for worker photo uploads.
- Move heavy work off request thread:
  - image compression
  - cloud upload
  - AI analysis
  - notification dispatch
- Provide retries, dead-letter handling, and DB job status tracking.

## Flow

1. Worker calls `POST /api/tasks/:id/photos` with image payload.
2. API stores photo metadata row quickly with:
   - `processing_status = queued`
   - placeholder `image_url = processing://pending`
   - original payload in `original_image_uri`
3. API inserts `background_jobs` row and enqueues `photo.process`.
4. API returns immediately with `201` and `jobKey`.
5. `photo.process` worker:
   - compresses image,
   - uploads to cloud storage,
   - updates `task_photos.image_url`,
   - enqueues `ai.photo-analysis`,
   - enqueues `notification.send`.
6. AI worker stores insight + updates photo AI fields.
7. Event emitter notifies supervisor room when upload/insight is ready.

## Retry and Dead-Letter

- All jobs use exponential backoff and bounded attempts.
- On final failure, queue writes to dead-letter memory store and triggers dead-letter handler.
- Dead-letter handler updates `background_jobs.status = dead-letter`.

## Status Tracking

- `background_jobs` stores per-job status:
  - `queued`, `processing`, `completed`, `failed`, `dead-letter`
- `task_photos` stores processing lifecycle:
  - `queued`, `uploaded`, `completed`, `failed`

## API

- `GET /api/tasks/jobs/:jobKey` for polling status by mobile app.
