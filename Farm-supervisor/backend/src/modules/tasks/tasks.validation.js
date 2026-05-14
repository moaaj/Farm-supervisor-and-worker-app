function requireCreateTaskFields(req, res, next) {
  const { title, taskType, startDate, endDate } = req.body || {};
  if (!title || !taskType || !startDate || !endDate) {
    return res.status(400).json({
      success: false,
      error: "Missing required fields: title, taskType, startDate, endDate",
    });
  }
  next();
}

function requireStatusUpdateFields(req, res, next) {
  const { status, workerId } = req.body || {};
  if (!status) {
    return res.status(400).json({ success: false, error: "status is required" });
  }
  if (!workerId) {
    return res.status(400).json({ success: false, error: "workerId is required" });
  }
  next();
}

module.exports = {
  requireCreateTaskFields,
  requireStatusUpdateFields,
};
