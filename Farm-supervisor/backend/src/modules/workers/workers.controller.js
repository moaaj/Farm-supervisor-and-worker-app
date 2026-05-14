const workersService = require("./workers.service");

async function recommendWorkers(req, res) {
  try {
    const payload = req.method === "GET" ? req.query : req.body;
    const { taskType, topK } = payload || {};
    if (!taskType) {
      return res.status(400).json({ success: false, error: "taskType is required" });
    }

    const data = await workersService.getRecommendations({
      taskType,
      topK: Number(topK) || 3,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: error.message || "Failed to generate worker recommendations",
    });
  }
}

module.exports = {
  recommendWorkers,
};
