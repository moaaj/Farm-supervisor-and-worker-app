const pool = require("../../../db/config");
const { AI_INSIGHT_COLUMNS } = require("../../../db/column-lists");
const realtimeEmitter = require("../../realtime/event-emitter");
const aiRepository = require("./ai.repository");
const memoryStore = require("./memory.store");
const queue = require("../../infra/queue/queue.service");
const { withRetry } = require("../../infra/retry/retry.util");
const CircuitBreaker = require("../../infra/resilience/circuit-breaker");
const logger = require("../../infra/logging/logger");
const metrics = require("../../infra/monitoring/metrics.service");
const jobTracker = require("../../infra/queue/job-tracker.service");

const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const AI_MODEL = process.env.AI_MODEL || "gpt-4o-mini";

const aiQueue = [];
let processing = false;
const recentPhotoScanCache = new Map();
const PHOTO_SCAN_CACHE_TTL_MS = Number(process.env.AI_PHOTO_SCAN_CACHE_TTL_MS || 1000 * 60 * 20);
const aiCircuitBreaker = new CircuitBreaker({
  failureThreshold: Number(process.env.AI_CIRCUIT_FAILURE_THRESHOLD || 4),
  cooldownMs: Number(process.env.AI_CIRCUIT_COOLDOWN_MS || 30000),
  successThreshold: Number(process.env.AI_CIRCUIT_SUCCESS_THRESHOLD || 2),
});

const INTENT = {
  DELAYED_TASKS: "delayed_tasks",
  WORKER_PERFORMANCE: "worker_performance",
  PHOTO_ISSUES: "photo_issues",
  GENERAL: "general",
};

function buildFallbackInsight(task, photoUrl) {
  return {
    type: "photo-analysis",
    confidence: 0,
    verified: false,
    summary: "AI analysis unavailable. Photo stored successfully.",
    recommendations: [],
    taskId: task.id,
    photoUrl,
    source: "fallback",
  };
}

async function analyzeImageWithOpenAI({ photoUrl, task }) {
  if (!OPENAI_API_KEY) {
    return buildFallbackInsight(task, photoUrl);
  }

  const taskContext = [task.title, task.description].filter(Boolean).join(". ") || "farm task";
  const prompt = `Analyze this farm task photo for a palm oil plantation workflow.
Task context: ${taskContext}
Return strict JSON with keys:
- confidence (0-100 number)
- verified (boolean)
- summary (string)
- recommendations (array of short strings, max 3)`;

  let response;
  try {
    response = await aiCircuitBreaker.fire(() =>
      withRetry(
        () =>
          fetch("https://api.openai.com/v1/chat/completions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${OPENAI_API_KEY}`,
            },
            body: JSON.stringify({
              model: AI_MODEL,
              max_tokens: 280,
              messages: [
                {
                  role: "user",
                  content: [
                    { type: "text", text: prompt },
                    { type: "image_url", image_url: { url: photoUrl } },
                  ],
                },
              ],
            }),
          }),
        { attempts: 3, baseDelayMs: 300 },
      ),
    );
  } catch (error) {
    logger.warn("ai_photo_analysis_fallback", {
      reason: error?.message || "unknown",
      circuitState: aiCircuitBreaker.snapshot().state,
    });
    return buildFallbackInsight(task, photoUrl);
  }

  if (!response.ok) {
    return buildFallbackInsight(task, photoUrl);
  }

  const json = await response.json();
  const content = json?.choices?.[0]?.message?.content || "{}";
  let parsed = {};
  try {
    const match = content.match(/\{[\s\S]*\}/);
    parsed = match ? JSON.parse(match[0]) : {};
  } catch {
    parsed = {};
  }

  return {
    type: "photo-analysis",
    confidence: Math.max(0, Math.min(100, Number(parsed.confidence || 0))),
    verified: Boolean(parsed.verified),
    summary: parsed.summary || "Image analyzed.",
    recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations.slice(0, 3) : [],
    taskId: task.id,
    photoUrl,
    source: response.ok ? "openai" : "fallback",
  };
}

async function persistInsight(taskId, insight) {
  const result = await pool.query(
    `INSERT INTO ai_insights (
      task_id, insight_type, confidence, verified, summary, recommendations, metadata
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7)
    RETURNING ${AI_INSIGHT_COLUMNS}`,
    [
      taskId,
      insight.type,
      insight.confidence ?? null,
      insight.verified ?? null,
      insight.summary || "",
      JSON.stringify(insight.recommendations || []),
      JSON.stringify({ source: insight.source, photoUrl: insight.photoUrl }),
    ],
  );
  return result.rows[0];
}

async function processNext() {
  if (processing) return;
  processing = true;
  try {
    while (aiQueue.length > 0) {
      const job = aiQueue.shift();
      try {
        const insight = await analyzeImageWithOpenAI(job);
        const saved = await persistInsight(job.task.id, insight);
        if (job.photoId) {
          await aiRepository.updateTaskPhotoAiResult(job.photoId, insight);
        }
        realtimeEmitter.emitAiInsightReady({
          task: job.task,
          insight: {
            id: saved.id,
            confidence: saved.confidence,
            verified: saved.verified,
            summary: saved.summary,
            recommendations: saved.recommendations,
          },
        });
      } catch (err) {
        logger.error("ai_job_failed", { error: err?.message || "unknown" });
      }
    }
  } finally {
    processing = false;
  }
}

function enqueueTaskPhotoAnalysis({ task, photoUrl, photoId = null, jobKey = null }) {
  queue.enqueue("ai.photo-analysis", { task, photoUrl, photoId, jobKey }, { attempts: 3, backoff: { type: "exponential", delay: 700 } })
    .then((result) => {
      if (!result.queued) {
        aiQueue.push({ task, photoUrl, photoId, jobKey });
        setImmediate(() => {
          processNext().catch((err) => console.error("AI queue error:", err.message));
        });
      }
    })
    .catch(() => {
      aiQueue.push({ task, photoUrl, photoId, jobKey });
      setImmediate(() => {
        processNext().catch((err) => console.error("AI queue error:", err.message));
      });
    });
}

function shouldScanPhoto(photoId) {
  if (!photoId) return true;
  const last = recentPhotoScanCache.get(photoId);
  const now = Date.now();
  if (last && now - last < PHOTO_SCAN_CACHE_TTL_MS) return false;
  recentPhotoScanCache.set(photoId, now);
  if (recentPhotoScanCache.size > 2000) {
    // prune old cache entries
    for (const [id, ts] of recentPhotoScanCache.entries()) {
      if (now - ts > PHOTO_SCAN_CACHE_TTL_MS) recentPhotoScanCache.delete(id);
    }
  }
  return true;
}

function triggerRealtimePhotoIssueScan(latestPhotos = []) {
  const candidates = latestPhotos
    .filter((p) => p?.image_url)
    .slice(0, 6)
    .filter((p) => shouldScanPhoto(p.id));

  if (!candidates.length) return { queued: 0 };

  setImmediate(() => {
    for (const photo of candidates) {
      aiQueue.push({
        photoId: photo.id,
        photoUrl: photo.image_url,
        task: {
          id: photo.task_id,
          title: photo.task_title,
          description: photo.caption || "",
        },
      });
    }
    processNext().catch((err) => console.error("AI realtime photo scan error:", err.message));
  });

  return { queued: candidates.length };
}

async function buildRealtimePhotoIssueContext() {
  const latestPhotos = await aiRepository.getLatestTaskPhotos(12);
  const flaggedToday = await aiRepository.getTodayPhotoIssues(20);
  const queueMeta = triggerRealtimePhotoIssueScan(latestPhotos);

  const severe = flaggedToday.filter(
    (p) => p.ai_verified === false || (p.ai_confidence != null && Number(p.ai_confidence) < 45),
  );

  return {
    snapshotAt: new Date().toISOString(),
    latestPhotoCount: latestPhotos.length,
    flaggedPhotoCount: flaggedToday.length,
    severeIssueCount: severe.length,
    asyncVisionQueued: queueMeta.queued,
    latestPhotos: latestPhotos.slice(0, 5).map((p) => ({
      taskId: p.task_id,
      taskTitle: p.task_title || "Untitled",
      taskStatus: p.task_status || null,
      area: p.area_name || null,
      aiVerified: p.ai_verified,
      aiConfidence: p.ai_confidence,
      capturedAt: p.created_at,
    })),
  };
}

function detectIntent(query = "") {
  const q = String(query).toLowerCase();
  if (q.includes("delay") || q.includes("overdue") || q.includes("late")) return INTENT.DELAYED_TASKS;
  if (q.includes("worker performance") || q.includes("performance") || q.includes("best worker"))
    return INTENT.WORKER_PERFORMANCE;
  if (q.includes("photo") || q.includes("image") || q.includes("issue detected")) return INTENT.PHOTO_ISSUES;
  return INTENT.GENERAL;
}

async function retrieveContext(intent) {
  const summary = await aiRepository.getTaskSummary();
  if (intent === INTENT.DELAYED_TASKS) {
    return { intent, summary, delayedTasks: await aiRepository.getDelayedTasks(20) };
  }
  if (intent === INTENT.WORKER_PERFORMANCE) {
    return { intent, summary, workerPerformance: await aiRepository.getWorkerPerformance(20) };
  }
  if (intent === INTENT.PHOTO_ISSUES) {
    return {
      intent,
      summary,
      photoIssues: await aiRepository.getTodayPhotoIssues(20),
      realtimePhotoAnalysis: await buildRealtimePhotoIssueContext(),
    };
  }
  return {
    intent,
    summary,
    delayedTasks: await aiRepository.getDelayedTasks(8),
    workerPerformance: await aiRepository.getWorkerPerformance(8),
    photoIssues: await aiRepository.getTodayPhotoIssues(8),
    realtimePhotoAnalysis: await buildRealtimePhotoIssueContext(),
  };
}

function buildRagPrompt(userQuery, context) {
  return [
    "You are Farm Supervisor AI. Answer only using the provided DATA CONTEXT.",
    "Never invent facts. If required data is missing, respond with 'No data available'.",
    "Keep answers practical, concise, and operational.",
    "Output only the requested JSON schema.",
    "",
    `USER QUERY: ${userQuery}`,
    "",
    `DATA CONTEXT (JSON): ${JSON.stringify(context)}`,
  ].join("\n");
}

function hasIntentData(context) {
  if (context.intent === INTENT.DELAYED_TASKS) return (context.delayedTasks || []).length > 0;
  if (context.intent === INTENT.WORKER_PERFORMANCE) return (context.workerPerformance || []).length > 0;
  if (context.intent === INTENT.PHOTO_ISSUES) return (context.photoIssues || []).length > 0;
  return (
    (context.delayedTasks || []).length > 0 ||
    (context.workerPerformance || []).length > 0 ||
    (context.photoIssues || []).length > 0
  );
}

function structuredFallbackContextAnswer(userQuery, context) {
  const intent = context.intent;
  if (intent === INTENT.DELAYED_TASKS) {
    const tasks = context.delayedTasks || [];
    if (!tasks.length) {
      return {
        summary: "No data available",
        keyInsights: ["No delayed tasks found in current data."],
        actionableRecommendations: ["No action needed on delays right now. Continue monitoring daily."],
      };
    }
    return {
      summary: `${tasks.length} delayed task(s) detected.`,
      keyInsights: tasks
        .slice(0, 3)
        .map((t) => `${t.title} is overdue since ${t.end_date}${t.assigned_to_name ? ` (assigned to ${t.assigned_to_name})` : ""}.`),
      actionableRecommendations: [
        "Reassign or escalate highest priority overdue tasks.",
        "Contact assigned workers and confirm blockers.",
        "Update target dates for tasks that cannot be completed today.",
      ],
    };
  }
  if (intent === INTENT.WORKER_PERFORMANCE) {
    const workers = context.workerPerformance || [];
    if (!workers.length) {
      return {
        summary: "No data available",
        keyInsights: ["No worker performance records found."],
        actionableRecommendations: ["Ensure tasks are assigned with worker IDs to track performance."],
      };
    }
    return {
      summary: `Performance data available for ${workers.length} worker(s).`,
      keyInsights: workers
        .slice(0, 3)
        .map(
          (w) =>
            `${w.worker_name}: ${w.completed_tasks}/${w.total_tasks} completed (${w.completion_rate}% completion rate).`,
        ),
      actionableRecommendations: [
        "Use high-performing workers for critical tasks.",
        "Coach workers with low completion rates and review workload.",
        "Balance assignments to reduce open-task backlog.",
      ],
    };
  }
  if (intent === INTENT.PHOTO_ISSUES) {
    const issues = context.photoIssues || [];
    const realtime = context.realtimePhotoAnalysis || {};
    if (!issues.length) {
      return {
        summary: "No data available",
        keyInsights: [
          "No photo issues detected today in available records.",
          `Real-time vision checks queued: ${realtime.asyncVisionQueued || 0}.`,
        ],
        actionableRecommendations: [
          "Keep photo submission quality checks enabled for all field updates.",
          "Ask again in a few seconds to include freshly analyzed photos.",
        ],
      };
    }
    return {
      summary: `${issues.length} photo issue(s) detected today.`,
      keyInsights: issues
        .slice(0, 3)
        .map(
          (p) =>
            `Task #${p.task_id} (${p.task_title || "Untitled"}) has low/failed verification (confidence: ${p.ai_confidence ?? "N/A"}).`,
        ),
      actionableRecommendations: [
        "Request clearer replacement photos from assigned workers.",
        "Follow up on tasks with repeated low-confidence image evidence.",
        "Inspect critical flagged tasks on-site if needed.",
        `Real-time vision checks running in background for latest uploads (${realtime.asyncVisionQueued || 0} queued).`,
      ],
    };
  }
  return {
    summary: hasIntentData(context)
      ? `Task overview: ${context.summary?.total || 0} total tasks.`
      : "No data available",
    keyInsights: [
      `Pending: ${context.summary?.pending || 0}, In Progress: ${context.summary?.in_progress || 0}, Completed: ${
        context.summary?.completed || 0
      }.`,
    ],
    actionableRecommendations: [
      "Review delayed and in-progress tasks first.",
      "Check worker performance before assigning urgent tasks.",
      "Investigate flagged photos before closing tasks.",
    ],
  };
}

function safeParseStructured(content) {
  try {
    const parsed = JSON.parse(content);
    if (!parsed || typeof parsed !== "object") return null;
    const summary = typeof parsed.summary === "string" ? parsed.summary : "No data available";
    const keyInsights = Array.isArray(parsed.keyInsights)
      ? parsed.keyInsights.map((x) => String(x)).slice(0, 6)
      : ["No data available"];
    const actionableRecommendations = Array.isArray(parsed.actionableRecommendations)
      ? parsed.actionableRecommendations.map((x) => String(x)).slice(0, 6)
      : ["No data available"];
    return { summary, keyInsights, actionableRecommendations };
  } catch {
    return null;
  }
}

function formatStructuredAsText(structured) {
  return [
    `Summary: ${structured.summary}`,
    `Key Insights: ${structured.keyInsights.join(" | ")}`,
    `Actionable Recommendations: ${structured.actionableRecommendations.join(" | ")}`,
  ].join("\n");
}

async function generateAnswerWithContext(userQuery, context) {
  const fallbackStructured = structuredFallbackContextAnswer(userQuery, context);
  if (!OPENAI_API_KEY) {
    return {
      answer: formatStructuredAsText(fallbackStructured),
      structured: fallbackStructured,
      source: "fallback",
    };
  }

  let response;
  try {
    response = await aiCircuitBreaker.fire(() =>
      withRetry(
        () =>
          fetch("https://api.openai.com/v1/chat/completions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${OPENAI_API_KEY}`,
            },
            body: JSON.stringify({
              model: AI_MODEL,
              temperature: 0.2,
              max_tokens: 450,
              response_format: {
                type: "json_schema",
                json_schema: {
                  name: "supervisor_structured_response",
                  strict: true,
                  schema: {
                    type: "object",
                    additionalProperties: false,
                    properties: {
                      summary: { type: "string" },
                      keyInsights: { type: "array", items: { type: "string" } },
                      actionableRecommendations: { type: "array", items: { type: "string" } },
                    },
                    required: ["summary", "keyInsights", "actionableRecommendations"],
                  },
                },
              },
              messages: [
                {
                  role: "system",
                  content:
                    "Grounded farm operations assistant. Use only context data. If missing, return 'No data available'.",
                },
                { role: "user", content: buildRagPrompt(userQuery, context) },
              ],
            }),
          }),
        { attempts: 2, baseDelayMs: 250 },
      ),
    );
  } catch (error) {
    metrics.recordError();
    logger.warn("ai_chat_fallback", {
      reason: error?.message || "unknown",
      circuitState: aiCircuitBreaker.snapshot().state,
    });
    return {
      answer: formatStructuredAsText(fallbackStructured),
      structured: fallbackStructured,
      source: "fallback",
    };
  }

  if (!response.ok) {
    return {
      answer: formatStructuredAsText(fallbackStructured),
      structured: fallbackStructured,
      source: "fallback",
    };
  }

  const data = await response.json();
  const content = data?.choices?.[0]?.message?.content || "";
  const structured = safeParseStructured(content) || fallbackStructured;
  return {
    answer: formatStructuredAsText(structured),
    structured,
    source: "openai",
    usage: data?.usage,
  };
}

async function answerSupervisorQuery(query) {
  const intent = detectIntent(query);
  const context = await retrieveContext(intent);
  const output = await generateAnswerWithContext(query, context);
  return {
    intent,
    context,
    ...output,
  };
}

function buildPersonalizationProfile({ role = "supervisor", name = "Supervisor", farmContext = {} } = {}) {
  return {
    role,
    name,
    farmStats: {
      activeTasks: farmContext.activeTasks ?? null,
      workers: farmContext.workers ?? null,
      maintenance: farmContext.maintenance ?? null,
      areas: farmContext.areas ?? null,
    },
  };
}

async function getSessionMemory(sessionId) {
  const shortTerm = memoryStore.buildMemoryContext(sessionId);
  const longTerm = await aiRepository.getRecentSessionTurns(sessionId, 8);
  return {
    shortTerm,
    longTerm,
  };
}

async function appendConversationMemory(sessionId, userMessage, assistantMessage) {
  memoryStore.appendTurn(sessionId, { user: userMessage, assistant: assistantMessage });
  await aiRepository.saveConversationTurn(sessionId, "user", String(userMessage || ""));
  await aiRepository.saveConversationTurn(sessionId, "assistant", String(assistantMessage || ""));
}

module.exports = {
  enqueueTaskPhotoAnalysis,
  detectIntent,
  retrieveContext,
  answerSupervisorQuery,
  buildPersonalizationProfile,
  getSessionMemory,
  appendConversationMemory,
  getAiCircuitState: () => aiCircuitBreaker.snapshot(),
};

queue.registerProcessor("ai.photo-analysis", async ({ task, photoUrl, photoId = null, jobKey = null }) => {
  try {
    if (jobKey) {
      await jobTracker.markJobStatus(jobKey, "processing").catch(() => null);
    }
    const insight = await analyzeImageWithOpenAI({ task, photoUrl });
    const saved = await persistInsight(task.id, insight);
    if (photoId) {
      await aiRepository.updateTaskPhotoAiResult(photoId, insight);
    }
    if (jobKey) {
      await jobTracker
        .markJobStatus(jobKey, "completed", {
          result: { taskId: task.id, photoId, insightId: saved.id, confidence: saved.confidence },
        })
        .catch(() => null);
    }
    realtimeEmitter.emitAiInsightReady({
      task,
      insight: {
        id: saved.id,
        confidence: saved.confidence,
        verified: saved.verified,
        summary: saved.summary,
        recommendations: saved.recommendations,
      },
    });
  } catch (error) {
    if (jobKey) {
      await jobTracker
        .markJobStatus(jobKey, "failed", { errorMessage: error?.message || "ai.photo-analysis failed" })
        .catch(() => null);
    }
    throw error;
  }
});
