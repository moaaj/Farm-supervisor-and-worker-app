const pool = require("../../../db/config");
const { TASK_PHOTO_COLUMNS } = require("../../../db/column-lists");
const queue = require("../../infra/queue/queue.service");
const jobTracker = require("../../infra/queue/job-tracker.service");
const { uploadTaskPhoto } = require("../../services/image-storage.service");
const aiService = require("../ai/ai.service");
const realtimeEmitter = require("../../realtime/event-emitter");
const logger = require("../../infra/logging/logger");

async function processPhotoPipeline(payload = {}) {
  const {
    jobKey,
    photoId,
    taskId,
    workerId,
    workerName,
    caption,
    imageUri,
    gpsVerified,
    gpsDistance,
  } = payload;
  if (!photoId || !taskId || !imageUri) {
    throw new Error("Missing required payload fields: photoId, taskId, imageUri");
  }
  await jobTracker.markJobStatus(jobKey, "processing");

  const uploadResult = await uploadTaskPhoto({
    taskId: Number(taskId),
    workerId: workerId || null,
    imageUri,
  });

  const updateResult = await pool.query(
    `UPDATE task_photos
     SET image_url = $1,
         processing_status = 'uploaded',
         processing_error = NULL,
         worker_id = COALESCE($2, worker_id),
         worker_name = COALESCE($3, worker_name),
         caption = COALESCE($4, caption),
         gps_verified = COALESCE($5, gps_verified),
         gps_distance = COALESCE($6, gps_distance)
     WHERE id = $7
     RETURNING ${TASK_PHOTO_COLUMNS}`,
    [
      uploadResult.url,
      workerId || null,
      workerName || null,
      caption || null,
      gpsVerified ?? null,
      gpsDistance ?? null,
      Number(photoId),
    ],
  );
  const photo = updateResult.rows[0];
  if (!photo) throw new Error("Uploaded photo metadata row not found");

  const taskResult = await pool.query(
    `SELECT id, title, description, task_type, status, priority, progress,
            assigned_to_id, assigned_to_name, created_by_supervisor_id,
            area_id, area_name, created_at, updated_at
     FROM tasks WHERE id = $1`,
    [Number(taskId)],
  );
  const task = taskResult.rows[0];
  if (!task) throw new Error("Task not found for photo pipeline");

  // Queue AI stage in background and emit upload event for supervisor immediately.
  const aiJobKey = `${jobKey}:ai`;
  await jobTracker.createJobRecord({
    jobKey: aiJobKey,
    jobName: "ai.photo-analysis",
    payload: { taskId: Number(taskId), photoId: Number(photoId) },
    maxAttempts: 3,
  });
  aiService.enqueueTaskPhotoAnalysis({ task, photoUrl: photo.image_url, photoId: Number(photoId), jobKey: aiJobKey });
  realtimeEmitter.emitPhotoUploaded({ task, photo });
  const notificationJobKey = `${jobKey}:notification`;
  await jobTracker.createJobRecord({
    jobKey: notificationJobKey,
    jobName: "notification.send",
    payload: { taskId: Number(taskId), photoId: Number(photoId), type: "photoUploaded" },
    maxAttempts: 3,
  });
  await queue.enqueue(
    "notification.send",
    {
      jobKey: notificationJobKey,
      type: "photoUploaded",
      taskId: Number(taskId),
      photoId: Number(photoId),
    },
    { attempts: 3, backoff: { type: "exponential", delay: 500 } },
  );

  await pool.query(
    `UPDATE task_photos SET processing_status = 'completed', processing_error = NULL WHERE id = $1`,
    [Number(photoId)],
  );
  await jobTracker.markJobStatus(jobKey, "completed", {
    result: {
      photoId: Number(photoId),
      taskId: Number(taskId),
      imageUrl: photo.image_url,
      provider: uploadResult.provider,
      bytes: uploadResult.bytes,
    },
  });
}

function registerPhotoProcessingWorker() {
  queue.registerProcessor("photo.process", async (payload) => {
    try {
      await processPhotoPipeline(payload);
    } catch (error) {
      const jobKey = payload?.jobKey;
      if (jobKey) {
        await jobTracker.markJobStatus(jobKey, "failed", {
          errorMessage: error?.message || "photo.process failed",
        });
      }
      if (payload?.photoId) {
        await pool.query(
          `UPDATE task_photos
           SET processing_status = 'failed',
               processing_error = $2
           WHERE id = $1`,
          [Number(payload.photoId), error?.message || "photo.process failed"],
        );
      }
      throw error;
    }
  });

  queue.registerProcessor("notification.send", async (payload = {}) => {
    logger.info("notification_job_processed", {
      type: payload.type || "unknown",
      taskId: payload.taskId || null,
      photoId: payload.photoId || null,
    });
    if (payload.jobKey) {
      await jobTracker.markJobStatus(payload.jobKey, "completed", {
        result: { delivered: true, type: payload.type || "unknown" },
      });
    }
  });
}

module.exports = {
  registerPhotoProcessingWorker,
};
