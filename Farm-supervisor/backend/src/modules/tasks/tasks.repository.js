const pool = require("../../../db/config");

async function findAll(filters = {}) {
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

  const query = `
    SELECT
      t.*,
      w.full_name AS assigned_to_name,
      s.full_name AS created_by_name
    FROM tasks t
    LEFT JOIN users w ON w.id = t.assigned_to_id AND w.role = 'worker'
    LEFT JOIN users s ON s.id = t.created_by_supervisor_id AND s.role = 'supervisor'
    ${where}
    ORDER BY t.created_at DESC
  `;

  const result = await pool.query(query, params);
  return result.rows;
}

async function findById(taskId) {
  const result = await pool.query(
    `
      SELECT
        t.*,
        w.full_name AS assigned_to_name,
        s.full_name AS created_by_name
      FROM tasks t
      LEFT JOIN users w ON w.id = t.assigned_to_id AND w.role = 'worker'
      LEFT JOIN users s ON s.id = t.created_by_supervisor_id AND s.role = 'supervisor'
      WHERE t.id = $1
    `,
    [Number(taskId)],
  );
  return result.rows[0] || null;
}

async function findByClientRequestId(clientRequestId) {
  if (!clientRequestId) return null;
  const result = await pool.query(
    `
      SELECT
        t.*,
        w.full_name AS assigned_to_name,
        s.full_name AS created_by_name
      FROM tasks t
      LEFT JOIN users w ON w.id = t.assigned_to_id AND w.role = 'worker'
      LEFT JOIN users s ON s.id = t.created_by_supervisor_id AND s.role = 'supervisor'
      WHERE t.client_request_id = $1
      LIMIT 1
    `,
    [clientRequestId],
  );
  return result.rows[0] || null;
}

async function create(payload) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    if (payload.clientRequestId) {
      const existing = await client.query(
        `
          SELECT
            t.*,
            w.full_name AS assigned_to_name,
            s.full_name AS created_by_name
          FROM tasks t
          LEFT JOIN users w ON w.id = t.assigned_to_id AND w.role = 'worker'
          LEFT JOIN users s ON s.id = t.created_by_supervisor_id AND s.role = 'supervisor'
          WHERE t.client_request_id = $1
          LIMIT 1
        `,
        [payload.clientRequestId],
      );
      if (existing.rows[0]) {
        await client.query("COMMIT");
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
        RETURNING *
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
        SELECT *
        FROM tasks
        WHERE id = $1
        FOR UPDATE
      `,
      [Number(taskId)],
    );
    const currentTask = current.rows[0];
    if (!currentTask) {
      await client.query("COMMIT");
      return { kind: "not_found", task: null };
    }

    if (Number(currentTask.assigned_to_id) !== Number(workerId)) {
      await client.query("COMMIT");
      return { kind: "forbidden", task: null };
    }

    if (
      expectedUpdatedAt &&
      new Date(currentTask.updated_at).getTime() !== new Date(expectedUpdatedAt).getTime()
    ) {
      await client.query("COMMIT");
      return { kind: "conflict", task: null };
    }

    const result = await client.query(
      `
        UPDATE tasks
        SET status = $1,
            progress = COALESCE($2, progress),
            updated_at = CURRENT_TIMESTAMP
        WHERE id = $3
        RETURNING *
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
  const result = await pool.query(
    `
      SELECT
        t.*,
        w.full_name AS assigned_to_name,
        s.full_name AS created_by_name
      FROM tasks t
      LEFT JOIN users w ON w.id = t.assigned_to_id AND w.role = 'worker'
      LEFT JOIN users s ON s.id = t.created_by_supervisor_id AND s.role = 'supervisor'
      WHERE t.id = $1
    `,
    [Number(taskId)],
  );
  return result.rows[0] || null;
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

async function findTaskPhotos(taskId) {
  try {
    const result = await pool.query(
      `
        SELECT id, task_id, image_url, caption, worker_id, worker_name, created_at
        FROM task_photos
        WHERE task_id = $1
        ORDER BY created_at DESC
      `,
      [Number(taskId)],
    );
    return result.rows;
  } catch {
    // `task_photos` table may not exist yet in legacy deployments.
    return [];
  }
}

module.exports = {
  findAll,
  findById,
  findByClientRequestId,
  create,
  updateStatus,
  findByIdWithRelationships,
  findSupervisorId,
  findTaskPhotos,
  dequeuePendingOutbox,
  markOutboxProcessed,
  markOutboxFailedAttempt,
};
