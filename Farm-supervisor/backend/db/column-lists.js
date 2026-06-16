/** Explicit column lists for queries — avoid SELECT * / RETURNING *. */

const TASK_ROW_COLUMNS = `
  id, title, description, task_type, task_subtype, status, priority, progress,
  assigned_to_id, assigned_to_name, start_date, end_date,
  area_id, area_name, asset_id, asset_name, created_by_supervisor_id, client_request_id,
  created_at, updated_at
`.replace(/\s+/g, " ").trim();

const TASK_ROW_COLUMNS_T = TASK_ROW_COLUMNS.split(", ")
  .map((col) => `t.${col}`)
  .join(", ");

const AREA_COLUMNS = "id, name, description, status, created_at";

const ASSET_COLUMNS = "id, name, type, status, category, location, created_at";

const TASK_PHOTO_COLUMNS = `
  id, task_id, image_url, original_image_uri, processing_status, processing_error,
  caption, worker_id, worker_name, created_at, ai_confidence, ai_verified, gps_verified, gps_distance
`.replace(/\s+/g, " ").trim();

const TASK_PHOTO_LIST_COLUMNS = `
  id, task_id, image_url, processing_status, processing_error,
  caption, worker_id, worker_name, created_at, ai_confidence, ai_verified, gps_verified, gps_distance
`.replace(/\s+/g, " ").trim();

const AI_INSIGHT_COLUMNS = `
  id, task_id, insight_type, confidence, verified, summary, recommendations, metadata, created_at
`.replace(/\s+/g, " ").trim();

const USER_PROFILE_COLUMNS = `
  id, role, full_name, email, username, employee_code, status, profile_image, phone, created_at, last_login
`.replace(/\s+/g, " ").trim();

module.exports = {
  TASK_ROW_COLUMNS,
  TASK_ROW_COLUMNS_T,
  AREA_COLUMNS,
  ASSET_COLUMNS,
  TASK_PHOTO_COLUMNS,
  TASK_PHOTO_LIST_COLUMNS,
  AI_INSIGHT_COLUMNS,
  USER_PROFILE_COLUMNS,
};
