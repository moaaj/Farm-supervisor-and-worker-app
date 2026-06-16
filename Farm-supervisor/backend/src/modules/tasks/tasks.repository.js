const pool = require("../../../db/config");
const { parsePagination } = require("../../infra/http/pagination");
const { TASK_ROW_COLUMNS, TASK_ROW_COLUMNS_T, TASK_PHOTO_LIST_COLUMNS } = require("../../../db/column-lists");

const STATUS_FLOW = {
  Pending: ["In Progress"],
  "In Progress": ["Completed"],
  Completed: [],
};

function buildListWhere(filters = {}) {
  const { status, priority, search, assignedToId } = filters;
  const params = [];
  let i = 1;
  let where = "WHERE 1=1";

  if (status && status !== "All") {
    where += ` AND t.status = $${i++}`;
    params.push(status);
  }
  if (priority) {
    where += ` AND t.priority = $${i++}`;
    params.push(priority);
  }
  if (assignedToId) {
    where += ` AND t.assigned_to_id = $${i++}`;
    params.push(Number(assignedToId));
  }
  if (search) {
    where += ` AND (t.title ILIKE $${i} OR t.description ILIKE $${i} OR w.full_name ILIKE $${i})`;
    params.push(`%${search}%`);
    i += 1;
  }

  return { where, params };
}

async function findAll(filters = {}) {
  const { where, params } = buildListWhere(filters);
  const { limit, offset } = parsePagination(filters, { defaultLimit: 25, maxLimit: 100 });

  const query = `
    SELECT
      ${TASK_ROW_COLUMNS_T},
      w.full_name AS assigned_to_name_resolved,
      s.full_name AS created_by_name
    FROM tasks t
    LEFT JOIN users w ON w.id = t.assigned_to_id AND w.role = 'worker'
    LEFT JOIN users s ON s.id = t.created_by_supervisor_id AND s.role = 'supervisor'
    ${where}
    ORDER BY t.created_at DESC
    LIMIT $${params.length + 1} OFFSET $${params.length + 2}
  `;

  const result = await pool.query(query, [...params, limit, offset]);
  return result.rows.map((row) => ({
    ...row,
    assigned_to_name: row.assigned_to_name_resolved || row.assigned_to_name,
    assigned_to_name_resolved: undefined,
  }));
}

async function countAll(filters = {}) {
  const { where, params } = buildListWhere(filters);
  const result = await pool.query(
    `
      SELECT COUNT(*)::int AS total
      FROM tasks t
      LEFT JOIN users w ON w.id = t.assigned_to_id AND w.role = 'worker'
      ${where}
    `,
    params,
  );
  return result.rows[0]?.total || 0;
}

async function findById(taskId) {
  const result = await pool.query(
    `
      SELECT
        ${TASK_ROW_COLUMNS_T},
        w.full_name AS assigned_to_name_resolved,
        s.full_name AS created_by_name
      FROM tasks t
      LEFT JOIN users w ON w.id = t.assigned_to_id AND w.role = 'worker'
      LEFT JOIN users s ON s.id = t.created_by_supervisor_id AND s.role = 'supervisor'
      WHERE t.id = $1
    `,
    [Number(taskId)],
  );
  const row = result.rows[0];
  if (!row) return null;
  return {
    ...row,
    assigned_to_name: row.assigned_to_name_resolved || row.assigned_to_name,
    assigned_to_name_resolved: undefined,
  };
}

async function findByClientRequestId(clientRequestId) {
  if (!clientRequestId) return null;
  const result = await pool.query(
    `
      SELECT
        ${TASK_ROW_COLUMNS_T},
        w.full_name AS assigned_to_name_resolved,
        s.full_name AS created_by_name
      FROM tasks t
      LEFT JOIN users w ON w.id = t.assigned_to_id AND w.role = 'worker'
      LEFT JOIN users s ON s.id = t.created_by_supervisor_id AND s.role = 'supervisor'
      WHERE t.client_request_id = $1
      LIMIT 1
    `,
    [clientRequestId],
  );
  const row = result.rows[0];
  if (!row) return null;
  return {
    ...row,
    assigned_to_name: row.assigned_to_name_resolved || row.assigned_to_name,
    assigned_to_name_resolved: undefined,
  };
}

async function create(payload) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    if (payload.clientRequestId) {
      const existing = await client.query(
        `
          SELECT ${TASK_ROW_COLUMNS_T}
          FROM tasks t
          WHERE t.client_request_id = $1
          LIMIT 1
        `,
        [payload.clientRequestId],
      );
      if (existing.rows[0]) {
        await client.query("ROLLBACK");
        return { task: existing.rows[0], created: false };
      }
    }

    const result = await client.query(
      `
        INSERT INTO tasks (
          title, description, task_type, task_subtype, status, priority, progress,
          assigned_to_id, assigned_to_name, start_date, end_date,
          area_id, area_name, asset_id, asset_name, created_by_supervisor_id, client_request_id
        )
        VALUES (
          $1, $2, $3, $4, 'Pending', $5, 0,
          $6, $7, $8, $9,
          $10, $11, $12, $13, $14, $15
        )
        RETURNING ${TASK_ROW_COLUMNS}
      `,
      [
        payload.title,
        payload.description || "",
        payload.taskType,
        payload.taskSubtype || null,
        payload.priority || "Medium",
        payload.assignedToId || null,
        payload.assignedToName || null,
        payload.startDate,
        payload.endDate,
        payload.areaId || null,
        payload.areaName || null,
        payload.assetId || null,
        payload.assetName || null,
        payload.createdBySupervisorId || null,
        payload.clientRequestId || null,
      ],
    );

    await client.query(
      `
        INSERT INTO outbox_events (event_type, payload)
        VALUES ($1, $2::jsonb)
      `,
      [
        "task.created",
        JSON.stringify({
          taskId: result.rows[0]?.id,
          assignedToId: result.rows[0]?.assigned_to_id || null,
        }),
      ],
    );

    await client.query("COMMIT");
    return { task: result.rows[0], created: true };
  } catch (error) {
    await client.query("ROLLBACK");
    if (error?.code === "23505" && payload.clientRequestId) {
      const existing = await findByClientRequestId(payload.clientRequestId);
      return { task: existing, created: false };
    }
    throw error;
  } finally {
    client.release();
  }
}

async function updateStatus(taskId, status, progress, workerId, expectedUpdatedAt) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const current = await client.query(
      `
        SELECT id, status, assigned_to_id, updated_at
        FROM tasks
        WHERE id = $1
        FOR UPDATE
      `,
      [Number(taskId)],
    );
    const currentTask = current.rows[0];
    if (!currentTask) {
      await client.query("ROLLBACK");
      return { kind: "not_found", task: null };
    }

    if (Number(currentTask.assigned_to_id) !== Number(workerId)) {
      await client.query("ROLLBACK");
      return { kind: "forbidden", task: null };
    }

    if (
      expectedUpdatedAt &&
      new Date(currentTask.updated_at).getTime() !== new Date(expectedUpdatedAt).getTime()
    ) {
      await client.query("ROLLBACK");
      return { kind: "conflict", task: null };
    }

    if (status !== currentTask.status) {
      const allowedNext = STATUS_FLOW[currentTask.status] || [];
      if (!allowedNext.includes(status)) {
        await client.query("ROLLBACK");
        return {
          kind: "invalid_transition",
          task: null,
          message: `Invalid transition: ${currentTask.status} -> ${status}`,
        };
      }
    }

    const result = await client.query(
      `
        UPDATE tasks
        SET status = $1,
            progress = COALESCE($2, progress),
            updated_at = CURRENT_TIMESTAMP
        WHERE id = $3
        RETURNING ${TASK_ROW_COLUMNS}
      `,
      [status, progress, Number(taskId)],
    );

    await client.query(
      `
        INSERT INTO outbox_events (event_type, payload)
        VALUES ($1, $2::jsonb)
      `,
      [
        "task.updated",
        JSON.stringify({
          taskId: result.rows[0]?.id,
          assignedToId: result.rows[0]?.assigned_to_id || null,
          status: result.rows[0]?.status || null,
        }),
      ],
    );

    await client.query("COMMIT");
    return { kind: "updated", task: result.rows[0] || null };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function findByIdWithRelationships(taskId) {
  return findById(taskId);
}

async function dequeuePendingOutbox(limit = 50) {
  const result = await pool.query(
    `
      SELECT id, event_type, payload, attempts
      FROM outbox_events
      WHERE status = 'pending'
      ORDER BY created_at ASC
      LIMIT $1
    `,
    [limit],
  );
  return result.rows;
}

async function markOutboxProcessed(id) {
  await pool.query(
    `
      UPDATE outbox_events
      SET status = 'processed',
          processed_at = CURRENT_TIMESTAMP
      WHERE id = $1
    `,
    [Number(id)],
  );
}

async function markOutboxFailedAttempt(id) {
  await pool.query(
    `
      UPDATE outbox_events
      SET attempts = attempts + 1,
          status = CASE WHEN attempts + 1 >= 5 THEN 'failed' ELSE 'pending' END
      WHERE id = $1
    `,
    [Number(id)],
  );
}

async function findSupervisorId() {
  const result = await pool.query(
    `
      SELECT id
      FROM users
      WHERE role = 'supervisor'
      ORDER BY id
      LIMIT 1
    `,
  );
  return result.rows[0]?.id || null;
}

async function findTaskPhotos(taskId, { page, limit, offset } = {}) {
  try {
    const pagination = parsePagination({ page, limit, offset }, { defaultLimit: 20, maxLimit: 100 });
    const result = await pool.query(
      `
        SELECT ${TASK_PHOTO_LIST_COLUMNS}
        FROM task_photos
        WHERE task_id = $1
        ORDER BY created_at DESC
        LIMIT $2 OFFSET $3
      `,
      [Number(taskId), pagination.limit, pagination.offset],
    );
    return result.rows;
  } catch {
    return [];
  }
}

async function countTaskPhotos(taskId) {
  try {
    const result = await pool.query(
      `SELECT COUNT(*)::int AS total FROM task_photos WHERE task_id = $1`,
      [Number(taskId)],
    );
    return result.rows[0]?.total || 0;
  } catch {
    return 0;
  }
}

module.exports = {
  findAll,
  countAll,
  findById,
  findByClientRequestId,
  create,
  updateStatus,
  findByIdWithRelationships,
  findSupervisorId,
  findTaskPhotos,
  countTaskPhotos,
  dequeuePendingOutbox,
  markOutboxProcessed,
  markOutboxFailedAttempt,
};
