const featureFlags = require("../infra/feature-flags/feature-flags.service");

function withFeatureFlag(flagName, handler, fallbackHandler = null) {
  return async (req, res, next) => {
    try {
      const enabled = await featureFlags.isEnabled(flagName);
      if (enabled) return handler(req, res, next);
      if (fallbackHandler) return fallbackHandler(req, res, next);
      return res.status(404).json({
        success: false,
        error: `Feature '${flagName}' is disabled`,
        requestId: req.requestId || req.correlationId || null,
      });
    } catch (error) {
      return next(error);
    }
  };
}

module.exports = {
  withFeatureFlag,
};
