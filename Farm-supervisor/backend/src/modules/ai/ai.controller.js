const aiService = require("./ai.service");

async function queryAssistant(req, res) {
  try {
    const { query, sessionId, role, supervisorName, context = {} } = req.body || {};
    if (!query || !String(query).trim()) {
      return res.status(400).json({ success: false, error: "query is required" });
    }

    const result = await aiService.answerSupervisorQuery(String(query).trim());
    const memory = await aiService.getSessionMemory(sessionId || req.get("x-session-id"));
    const personalization = aiService.buildPersonalizationProfile({
      role: role || "supervisor",
      name: supervisorName || "Supervisor",
      farmContext: context || {},
    });

    await aiService.appendConversationMemory(
      sessionId || req.get("x-session-id"),
      String(query).trim(),
      result.answer || "",
    );

    return res.json({
      success: true,
      data: { ...result, memory, personalization },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: error.message || "Failed to answer query",
    });
  }
}

module.exports = {
  queryAssistant,
};
