const cacheService = require("../cache/cache.service");

const KNOWN_FLAGS = {
  aiV2Responses: process.env.FLAG_AI_V2_RESPONSES === "true",
  workerRecommendationsV2: process.env.FLAG_WORKER_RECOMMENDATIONS_V2 === "true",
  realtimeOutboxV2: process.env.FLAG_REALTIME_OUTBOX_V2 !== "false",
};

const RUNTIME_OVERRIDES_KEY = "feature-flags:runtime-overrides";

async function getOverrides() {
  return (await cacheService.get(RUNTIME_OVERRIDES_KEY)) || {};
}

async function setOverride(flagName, enabled) {
  if (!Object.prototype.hasOwnProperty.call(KNOWN_FLAGS, flagName)) {
    const err = new Error(`Unknown feature flag '${flagName}'`);
    err.statusCode = 400;
    throw err;
  }
  const current = await getOverrides();
  current[flagName] = Boolean(enabled);
  await cacheService.set(RUNTIME_OVERRIDES_KEY, current, 60 * 60 * 24);
  return current;
}

async function isEnabled(flagName) {
  const runtime = await getOverrides();
  if (Object.prototype.hasOwnProperty.call(runtime, flagName)) return Boolean(runtime[flagName]);
  return Boolean(KNOWN_FLAGS[flagName]);
}

async function getAllFlags() {
  const runtime = await getOverrides();
  const resolved = {};
  for (const key of Object.keys(KNOWN_FLAGS)) {
    resolved[key] = Object.prototype.hasOwnProperty.call(runtime, key)
      ? Boolean(runtime[key])
      : Boolean(KNOWN_FLAGS[key]);
  }
  return {
    defaults: { ...KNOWN_FLAGS },
    runtimeOverrides: runtime,
    resolved,
  };
}

module.exports = {
  isEnabled,
  getAllFlags,
  setOverride,
  KNOWN_FLAGS,
};
