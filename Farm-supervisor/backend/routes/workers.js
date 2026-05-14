const { createUsersRouter, fetchUsers } = require("./users");

// Legacy compatibility wrapper: /api/workers now delegates to /api/users?role=worker
const router = createUsersRouter({ defaultRole: "worker" });

router.getWorkersList = async () => fetchUsers({ role: "worker" });
router.getEnrichedWorkersList = async () => fetchUsers({ role: "worker" });

module.exports = router;

