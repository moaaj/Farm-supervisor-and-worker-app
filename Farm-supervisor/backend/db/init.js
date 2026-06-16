const pool = require("./config");
const { hashPassword } = require("../utils/auth");

const initDatabase = async () => {
  try {
    console.log("Initializing unified database...");

    await pool.query(`
      DO $$ BEGIN
        CREATE TYPE task_status AS ENUM ('Pending', 'In Progress', 'Completed', 'Cancelled');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `);

    await pool.query(`
      DO $$ BEGIN
        CREATE TYPE task_priority AS ENUM ('Low', 'Medium', 'High');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        role VARCHAR(20) NOT NULL CHECK (role IN ('worker', 'supervisor')),
        full_name VARCHAR(100) NOT NULL,
        email VARCHAR(255) NOT NULL UNIQUE,
        username VARCHAR(50) NOT NULL UNIQUE,
        password_hash VARCHAR(255) NOT NULL,
        employee_code VARCHAR(50) UNIQUE,
        status VARCHAR(20) DEFAULT 'Active',
        phone VARCHAR(20),
        profile_image TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        last_login TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
      CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
      CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
      CREATE INDEX IF NOT EXISTS idx_users_employee_code ON users(employee_code);
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS workers (
        id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        expertise TEXT[] DEFAULT '{}',
        availability VARCHAR(20) DEFAULT 'Available',
        experience INTEGER DEFAULT 0,
        suitability_score INTEGER DEFAULT 80,
        current_tasks TEXT[] DEFAULT '{}',
        location VARCHAR(100) DEFAULT 'Block A',
        remarks TEXT DEFAULT '',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_workers_availability ON workers(availability);
      CREATE INDEX IF NOT EXISTS idx_workers_location ON workers(location);
      CREATE INDEX IF NOT EXISTS idx_workers_suitability ON workers(suitability_score DESC);
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS supervisors (
        id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS areas (
        id SERIAL PRIMARY KEY,
        name VARCHAR(100) NOT NULL UNIQUE,
        description TEXT,
        status VARCHAR(20) DEFAULT 'Active',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_areas_status_name ON areas(status, name);
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS assets (
        id SERIAL PRIMARY KEY,
        name VARCHAR(100) NOT NULL,
        type VARCHAR(50),
        status VARCHAR(20) DEFAULT 'Available',
        category VARCHAR(50),
        location VARCHAR(100),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_assets_status ON assets(status);
      CREATE INDEX IF NOT EXISTS idx_assets_category ON assets(category);
      CREATE INDEX IF NOT EXISTS idx_assets_location ON assets(location);
      CREATE INDEX IF NOT EXISTS idx_assets_created_at ON assets(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_assets_name ON assets(name);
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS tasks (
        id SERIAL PRIMARY KEY,
        title VARCHAR(255) NOT NULL,
        description TEXT,
        task_type VARCHAR(50) NOT NULL,
        task_subtype VARCHAR(100),
        status task_status DEFAULT 'Pending',
        priority task_priority DEFAULT 'Medium',
        assigned_to_id INTEGER REFERENCES workers(id),
        assigned_to_name VARCHAR(100),
        start_date DATE NOT NULL,
        end_date DATE NOT NULL,
        progress INTEGER DEFAULT 0,
        area_id INTEGER REFERENCES areas(id),
        area_name VARCHAR(100),
        asset_id INTEGER REFERENCES assets(id),
        asset_name VARCHAR(100),
        created_by_supervisor_id INTEGER REFERENCES supervisors(id),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
      CREATE INDEX IF NOT EXISTS idx_tasks_priority ON tasks(priority);
      CREATE INDEX IF NOT EXISTS idx_tasks_assigned_to ON tasks(assigned_to_id);
      CREATE INDEX IF NOT EXISTS idx_tasks_area ON tasks(area_id);
      CREATE INDEX IF NOT EXISTS idx_tasks_dates ON tasks(start_date, end_date);
    `);

    await pool.query(`
      ALTER TABLE tasks ADD COLUMN IF NOT EXISTS created_by_supervisor_id INTEGER REFERENCES supervisors(id);
    `);

    await pool.query(`
      ALTER TABLE tasks ADD COLUMN IF NOT EXISTS client_request_id VARCHAR(120);
    `);

    await pool.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'tasks_progress_range_check'
        ) THEN
          ALTER TABLE tasks
          ADD CONSTRAINT tasks_progress_range_check CHECK (progress >= 0 AND progress <= 100);
        END IF;
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'tasks_date_range_check'
        ) THEN
          ALTER TABLE tasks
          ADD CONSTRAINT tasks_date_range_check CHECK (end_date >= start_date);
        END IF;
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'users_status_check'
        ) THEN
          ALTER TABLE users
          ADD CONSTRAINT users_status_check
          CHECK (status IN ('Active', 'Inactive', 'Suspended'));
        END IF;
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'workers_availability_check'
        ) THEN
          ALTER TABLE workers
          ADD CONSTRAINT workers_availability_check
          CHECK (availability IN ('Available', 'Busy', 'Unavailable', 'On Leave'));
        END IF;
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'task_photos_processing_status_check'
        ) THEN
          ALTER TABLE task_photos
          ADD CONSTRAINT task_photos_processing_status_check
          CHECK (processing_status IN ('queued', 'uploaded', 'processing', 'completed', 'failed'));
        END IF;
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'assets_status_check'
        ) THEN
          ALTER TABLE assets
          ADD CONSTRAINT assets_status_check
          CHECK (status IN ('Available', 'In Service', 'Maintenance', 'Retired', 'Unavailable'));
        END IF;
      END $$;
    `);

    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_tasks_created_by_supervisor ON tasks(created_by_supervisor_id);
    `);

    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_tasks_created_at ON tasks(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_tasks_assigned_status_created ON tasks(assigned_to_id, status, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_tasks_area_name ON tasks(area_name);
      CREATE INDEX IF NOT EXISTS idx_tasks_worker_created ON tasks(assigned_to_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_tasks_asset_id ON tasks(asset_id);
      CREATE INDEX IF NOT EXISTS idx_tasks_status_end_date ON tasks(status, end_date) WHERE status <> 'Completed';
      CREATE INDEX IF NOT EXISTS idx_tasks_assigned_status ON tasks(assigned_to_id, status);
    `);

    await pool.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_tasks_client_request_id
      ON tasks(client_request_id)
      WHERE client_request_id IS NOT NULL;
    `);

    await pool.query(`
      CREATE OR REPLACE FUNCTION enforce_task_status_transition()
      RETURNS TRIGGER AS $$
      BEGIN
        IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
          IF OLD.status = 'Pending' AND NEW.status <> 'In Progress' THEN
            RAISE EXCEPTION 'Invalid transition from % to %', OLD.status, NEW.status;
          ELSIF OLD.status = 'In Progress' AND NEW.status <> 'Completed' THEN
            RAISE EXCEPTION 'Invalid transition from % to %', OLD.status, NEW.status;
          ELSIF OLD.status = 'Completed' THEN
            RAISE EXCEPTION 'Completed tasks cannot transition to another status';
          END IF;
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
    `);

    await pool.query(`
      DROP TRIGGER IF EXISTS trg_enforce_task_status_transition ON tasks;
      CREATE TRIGGER trg_enforce_task_status_transition
      BEFORE UPDATE ON tasks
      FOR EACH ROW
      EXECUTE FUNCTION enforce_task_status_transition();
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS task_status_history (
        id SERIAL PRIMARY KEY,
        task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
        previous_status task_status,
        new_status task_status NOT NULL,
        changed_by_user_id INTEGER REFERENCES users(id),
        note TEXT,
        changed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_task_status_history_task_id ON task_status_history(task_id);
      CREATE INDEX IF NOT EXISTS idx_task_status_history_changed_at ON task_status_history(changed_at);
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS task_photos (
        id SERIAL PRIMARY KEY,
        task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
        image_url TEXT NOT NULL,
        original_image_uri TEXT,
        processing_status VARCHAR(30) NOT NULL DEFAULT 'queued',
        processing_error TEXT,
        caption TEXT,
        worker_id INTEGER REFERENCES users(id),
        worker_name VARCHAR(100),
        ai_confidence INTEGER,
        ai_verified BOOLEAN,
        gps_verified BOOLEAN,
        gps_distance NUMERIC,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_task_photos_task_created ON task_photos(task_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_task_photos_processing_status ON task_photos(processing_status);
      CREATE INDEX IF NOT EXISTS idx_task_photos_created_at ON task_photos(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_task_photos_created_ai_review
        ON task_photos(created_at DESC)
        WHERE ai_verified = false OR ai_confidence IS NULL OR ai_confidence < 60;
    `);

    await pool.query(`
      ALTER TABLE task_photos ADD COLUMN IF NOT EXISTS original_image_uri TEXT;
      ALTER TABLE task_photos ADD COLUMN IF NOT EXISTS processing_status VARCHAR(30) NOT NULL DEFAULT 'queued';
      ALTER TABLE task_photos ADD COLUMN IF NOT EXISTS processing_error TEXT;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS background_jobs (
        id SERIAL PRIMARY KEY,
        job_key VARCHAR(120) UNIQUE NOT NULL,
        job_name VARCHAR(80) NOT NULL,
        status VARCHAR(30) NOT NULL DEFAULT 'queued',
        payload JSONB NOT NULL DEFAULT '{}'::jsonb,
        result JSONB,
        error_message TEXT,
        attempts INTEGER NOT NULL DEFAULT 0,
        max_attempts INTEGER NOT NULL DEFAULT 3,
        dead_lettered BOOLEAN NOT NULL DEFAULT false,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        completed_at TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_background_jobs_status_created ON background_jobs(status, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_background_jobs_name_status ON background_jobs(job_name, status);
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS ai_insights (
        id SERIAL PRIMARY KEY,
        task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
        insight_type VARCHAR(50) NOT NULL,
        confidence INTEGER,
        verified BOOLEAN,
        summary TEXT,
        recommendations JSONB DEFAULT '[]'::jsonb,
        metadata JSONB DEFAULT '{}'::jsonb,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_ai_insights_task_created ON ai_insights(task_id, created_at DESC);
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS ai_chat_memory (
        id SERIAL PRIMARY KEY,
        session_id VARCHAR(120) NOT NULL,
        role VARCHAR(20) NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
        content TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_ai_chat_memory_session_created ON ai_chat_memory(session_id, created_at DESC);
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS worker_task_type_performance (
        worker_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        task_type VARCHAR(80) NOT NULL,
        assignments INTEGER DEFAULT 0,
        successes INTEGER DEFAULT 0,
        delayed INTEGER DEFAULT 0,
        failed INTEGER DEFAULT 0,
        avg_completion_hours NUMERIC DEFAULT 0,
        completion_rate NUMERIC DEFAULT 0,
        reliability_rate NUMERIC DEFAULT 0,
        adaptive_weight NUMERIC DEFAULT 1.0,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (worker_id, task_type)
      );
      CREATE INDEX IF NOT EXISTS idx_worker_perf_task_type ON worker_task_type_performance(task_type);
      CREATE INDEX IF NOT EXISTS idx_worker_perf_worker_id ON worker_task_type_performance(worker_id);
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS worker_recommendation_events (
        id SERIAL PRIMARY KEY,
        recommendation_id VARCHAR(120) UNIQUE NOT NULL,
        task_type VARCHAR(80) NOT NULL,
        area VARCHAR(120),
        recommended_worker_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
        selected_worker_id INTEGER REFERENCES users(id),
        task_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL,
        outcome_status VARCHAR(30),
        completion_time_hours NUMERIC,
        supervisor_feedback_useful BOOLEAN,
        supervisor_feedback_note TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_worker_rec_events_task_type ON worker_recommendation_events(task_type);
      CREATE INDEX IF NOT EXISTS idx_worker_rec_events_selected_worker ON worker_recommendation_events(selected_worker_id);
      CREATE INDEX IF NOT EXISTS idx_worker_rec_events_task_id ON worker_recommendation_events(task_id);
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS outbox_events (
        id SERIAL PRIMARY KEY,
        event_type VARCHAR(120) NOT NULL,
        payload JSONB NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'pending',
        attempts INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        processed_at TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_outbox_status_created ON outbox_events(status, created_at);
    `);

    await pool.query(`
      INSERT INTO areas (name, description)
      VALUES
        ('Block A - North Section', 'Main harvesting block'),
        ('Block B - Central Area', 'Mixed operations block'),
        ('Workshop & Storage', 'Equipment and maintenance area')
      ON CONFLICT (name) DO NOTHING;
    `);

    await pool.query(`
      INSERT INTO assets (name, type, status, category, location)
      VALUES
        ('Tractor T-01', 'Tractor', 'Available', 'Field Equipment', 'Block A'),
        ('Mini Grabber G-02', 'Grabber', 'Available', 'Field Equipment', 'Block B'),
        ('Sprayer S-03', 'Sprayer', 'In Service', 'Maintenance', 'Workshop'),
        ('Pickup Truck P-04', 'Vehicle', 'Available', 'Transport', 'Farm HQ')
      ON CONFLICT DO NOTHING;
    `);

    const defaultUsers = [
      { role: "worker", fullName: "Rahim", email: "rahim@plantation.com", username: "rahim", code: "WRK-001" },
      { role: "worker", fullName: "Bashar", email: "bashar@plantation.com", username: "bashar", code: "WRK-002" },
      { role: "worker", fullName: "Shakib Al Hasan", email: "shakib@plantation.com", username: "shakib", code: "WRK-003" },
      { role: "worker", fullName: "Mahmudullah Riyad", email: "mahmudullah@plantation.com", username: "mahmudullah", code: "WRK-004" },
      { role: "supervisor", fullName: "Default Supervisor", email: "supervisor@farm.local", username: "supervisor", code: "SUP-001" },
    ];

    for (const user of defaultUsers) {
      const created = await pool.query(
        `INSERT INTO users (role, full_name, email, username, password_hash, employee_code, status)
         VALUES ($1, $2, $3, $4, $5, $6, 'Active')
         ON CONFLICT (email) DO UPDATE SET
          role = EXCLUDED.role,
          full_name = EXCLUDED.full_name,
          username = EXCLUDED.username,
          password_hash = EXCLUDED.password_hash,
          employee_code = COALESCE(users.employee_code, EXCLUDED.employee_code)
         RETURNING id, role`,
        [user.role, user.fullName, user.email, user.username, hashPassword("password123"), user.code],
      );
      const userId = created.rows[0].id;
      if (user.role === "worker") {
        await pool.query(
          `INSERT INTO workers (id, expertise, availability, experience, suitability_score)
           VALUES ($1, $2, 'Available', 0, 80)
           ON CONFLICT (id) DO NOTHING`,
          [userId, ["Harvesting", "General Work", "Weeding"]],
        );
      } else if (user.role === "supervisor") {
        await pool.query(
          `INSERT INTO supervisors (id) VALUES ($1) ON CONFLICT (id) DO NOTHING`,
          [userId],
        );
      }
    }

    // Seed baseline completed tasks so worker "tasks done" stats are meaningful in fresh setups.
    const completedCountResult = await pool.query(
      `SELECT COUNT(*)::int AS completed_count FROM tasks WHERE status = 'Completed'`,
    );
    const completedCount = Number(completedCountResult.rows[0]?.completed_count || 0);

    if (completedCount === 0) {
      const workersResult = await pool.query(
        `SELECT u.id, u.full_name
         FROM users u
         WHERE u.role = 'worker'
         ORDER BY u.id
         LIMIT 4`,
      );
      const supervisorResult = await pool.query(
        `SELECT id FROM users WHERE role = 'supervisor' ORDER BY id LIMIT 1`,
      );
      const areaResult = await pool.query(`SELECT id, name FROM areas ORDER BY id LIMIT 1`);
      const assetResult = await pool.query(`SELECT id, name FROM assets ORDER BY id LIMIT 1`);

      const supervisorId = supervisorResult.rows[0]?.id || null;
      const area = areaResult.rows[0] || null;
      const asset = assetResult.rows[0] || null;

      for (const worker of workersResult.rows) {
        await pool.query(
          `INSERT INTO tasks (
            title, description, task_type, task_subtype, status, priority, progress,
            assigned_to_id, assigned_to_name, start_date, end_date,
            area_id, area_name, asset_id, asset_name, created_by_supervisor_id,
            created_at, updated_at
          )
          VALUES (
            $1, $2, 'Harvesting', 'Routine', 'Completed', 'Medium', 100,
            $3, $4, CURRENT_DATE - INTERVAL '4 days', CURRENT_DATE - INTERVAL '2 days',
            $5, $6, $7, $8, $9,
            CURRENT_TIMESTAMP - INTERVAL '4 days', CURRENT_TIMESTAMP - INTERVAL '1 day'
          )`,
          [
            `Completed Harvest Task - ${worker.full_name}`,
            "Seeded baseline completed task for worker performance stats.",
            worker.id,
            worker.full_name,
            area?.id || null,
            area?.name || null,
            asset?.id || null,
            asset?.name || null,
            supervisorId,
          ],
        );
      }
    }

    console.log("Unified schema ready: users, workers, supervisors, tasks, assets, areas.");
  } catch (error) {
    console.error("Database initialization error:", error);
  } finally {
    await pool.end();
  }
};

initDatabase();

