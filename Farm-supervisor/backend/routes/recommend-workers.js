const express = require("express");
const workersService = require("../src/modules/workers/workers.service");

const router = express.Router();

router.get("/", async (req, res) => {
  try {
    const { taskType, area, topK } = req.query || {};
    if (!taskType) {
      return res.status(400).json({ success: false, error: "taskType is required" });
    }
    const data = await workersService.getRecommendations({
      taskType,
      area,
      topK: Number(topK) || 3,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: error.message || "Failed to fetch worker recommendations",
    });
  }
});

router.post("/selection", async (req, res) => {
  try {
    const { recommendationId, selectedWorkerId, taskId } = req.body || {};
    if (!recommendationId) {
      return res.status(400).json({ success: false, error: "recommendationId is required" });
    }
    await workersService.logSelection({ recommendationId, selectedWorkerId, taskId });
    if (taskId) {
      await workersService.refreshLearningFromTask(taskId);
    }
    return res.json({ success: true, message: "Selection logged" });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message || "Failed to log selection" });
  }
});

router.post("/feedback", async (req, res) => {
  try {
    const { recommendationId, useful, note } = req.body || {};
    if (!recommendationId) {
      return res.status(400).json({ success: false, error: "recommendationId is required" });
    }
    await workersService.saveFeedback({ recommendationId, useful, note });
    return res.json({ success: true, message: "Feedback saved" });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message || "Failed to save feedback" });
  }
});

module.exports = router;
