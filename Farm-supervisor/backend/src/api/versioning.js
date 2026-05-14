const express = require("express");
const logger = require("../infra/logging/logger");

function mountVersionedApi(app, routeFactory) {
  const { legacyRouter, v1Router, v2Router } = routeFactory();
  if (legacyRouter) app.use("/api", legacyRouter);
  if (v1Router) app.use("/api/v1", v1Router);
  if (v2Router) app.use("/api/v2", v2Router);
  logger.info("api_versioning_mounted", {
    versions: ["legacy:/api", "v1:/api/v1", "v2:/api/v2"],
  });
}

function createVersionRouter(mounts) {
  const router = express.Router();
  for (const m of mounts) {
    router.use(m.path, m.router);
  }
  return router;
}

module.exports = {
  mountVersionedApi,
  createVersionRouter,
};
