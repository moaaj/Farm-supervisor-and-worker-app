# Intelligent Chatbot (RAG) Design

## Backend Architecture

- `ai.route.js`  
  Exposes API endpoints (example: `POST /api/domain/ai/query`).
- `ai.controller.js`  
  Thin request/response handling and validation.
- `ai.service.js`  
  AI orchestration:
  1. Intent detection
  2. Retrieval from DB (RAG)
  3. Prompt construction
  4. LLM response generation
- `ai.repository.js`  
  Lean SQL retrieval for operational context:
  - delayed tasks
  - worker performance
  - today's photo issues
  - task summary

## Prompt Design

System behavior:
- grounded responses only from provided context
- explicit "data unavailable" handling when context lacks facts
- concise operations-first tone
- include actionable next steps

Prompt template:
1. Role + grounding constraints
2. User query
3. Injected JSON context from repository retrieval

## Example Query Flow

`POST /api/domain/ai/query`

Input:
```json
{
  "query": "Which tasks are delayed?"
}
```

Pipeline:
1. detect intent -> `delayed_tasks`
2. run retrieval (`getDelayedTasks`, `getTaskSummary`)
3. build grounded prompt with retrieved rows
4. call model and return answer + used intent + context

Output shape:
```json
{
  "success": true,
  "data": {
    "intent": "delayed_tasks",
    "context": { "...": "retrieved DB context" },
    "answer": "Grounded AI response",
    "source": "openai"
  }
}
```

## Conversational Memory Design

### Short-term memory (implemented)
- Store: in-memory session store (`memory.store.js`)
- Key: `sessionId` from request body or `x-session-id` header
- Contents:
  - recent turns (user + assistant)
  - optional compact summary
- Bounded growth controls:
  - TTL expiry (`AI_MEMORY_TTL_MS`, default 6h)
  - max turns/session (`AI_MEMORY_MAX_TURNS`, default 24)
  - max sessions (`AI_MEMORY_MAX_SESSIONS`, default 500)

### Long-term memory (optional, implemented as best-effort)
- Table: `ai_chat_memory`
- Stores conversation turns by `session_id`
- Readback: latest turns are included in memory context when available
- If DB table is unavailable, system continues with short-term memory only

### Personalization
- Profile generated per request:
  - role (supervisor)
  - supervisor name
  - farm stats from context (tasks/workers/maintenance/areas)
- Prompt includes:
  - personalization profile
  - RAG operational data
  - memory context for follow-ups

### Example flow
1. User: "Which tasks are delayed?"
2. AI retrieves delayed tasks and responds.
3. User: "What about yesterday?"
4. AI uses session memory + latest context to interpret follow-up and respond without losing thread.

## Image + Realtime Farm Data Flow

When supervisor asks: "Any issues from photos?"

1. Intent routing marks query as `photo_issues`.
2. Retrieval loads:
   - latest task photos (`task_photos`)
   - current task status and area metadata
   - currently flagged photo issues
3. Service triggers non-blocking vision checks for newest photos (background queue).
4. Response returns immediately with:
   - issue summary from current DB signals
   - task/area-aware insights
   - note that live vision checks are queued
5. Fresh insights are persisted to `ai_insights` and synced into `task_photos` confidence/verification fields.
