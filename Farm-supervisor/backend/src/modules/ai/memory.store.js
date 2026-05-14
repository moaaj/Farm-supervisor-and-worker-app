const SESSION_TTL_MS = Number(process.env.AI_MEMORY_TTL_MS || 1000 * 60 * 60 * 6); // 6h
const MAX_TURNS_PER_SESSION = Number(process.env.AI_MEMORY_MAX_TURNS || 24);
const MAX_SESSIONS = Number(process.env.AI_MEMORY_MAX_SESSIONS || 500);

const sessions = new Map();

function nowMs() {
  return Date.now();
}

function pruneExpiredSessions() {
  const now = nowMs();
  for (const [key, value] of sessions.entries()) {
    if (value.expiresAt <= now) sessions.delete(key);
  }
}

function ensureCapacity() {
  if (sessions.size <= MAX_SESSIONS) return;
  const sorted = [...sessions.entries()].sort((a, b) => a[1].updatedAt - b[1].updatedAt);
  const toRemove = sessions.size - MAX_SESSIONS;
  for (let i = 0; i < toRemove; i += 1) {
    const key = sorted[i]?.[0];
    if (key) sessions.delete(key);
  }
}

function defaultSession() {
  const now = nowMs();
  return {
    turns: [],
    summary: "",
    createdAt: now,
    updatedAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
}

function getSession(sessionId) {
  if (!sessionId) return defaultSession();
  pruneExpiredSessions();
  const existing = sessions.get(sessionId);
  if (!existing) return defaultSession();
  return existing;
}

function saveSession(sessionId, session) {
  if (!sessionId) return;
  session.updatedAt = nowMs();
  session.expiresAt = nowMs() + SESSION_TTL_MS;
  session.turns = session.turns.slice(-MAX_TURNS_PER_SESSION);
  sessions.set(sessionId, session);
  ensureCapacity();
}

function appendTurn(sessionId, turn) {
  if (!sessionId) return;
  const session = getSession(sessionId);
  session.turns.push({
    user: String(turn?.user || ""),
    assistant: String(turn?.assistant || ""),
    ts: new Date().toISOString(),
  });
  saveSession(sessionId, session);
}

function setSummary(sessionId, summary) {
  if (!sessionId) return;
  const session = getSession(sessionId);
  session.summary = String(summary || "");
  saveSession(sessionId, session);
}

function buildMemoryContext(sessionId) {
  const session = getSession(sessionId);
  return {
    summary: session.summary || "",
    recentTurns: (session.turns || []).slice(-8),
    turnCount: session.turns.length,
  };
}

module.exports = {
  appendTurn,
  setSummary,
  buildMemoryContext,
};
