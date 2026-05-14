let winston = null;
try {
  // Optional hard dependency at runtime, but keep a fallback.
  // eslint-disable-next-line global-require
  winston = require("winston");
} catch {
  winston = null;
}

function normalizeMeta(meta = {}) {
  return Object.fromEntries(Object.entries(meta).filter(([, v]) => v !== undefined));
}

function fallbackLog(level, message, meta) {
  const payload = {
    level,
    message,
    timestamp: new Date().toISOString(),
    ...normalizeMeta(meta),
  };
  // eslint-disable-next-line no-console
  console[level === "error" ? "error" : "log"](JSON.stringify(payload));
}

let logger;
if (winston) {
  logger = winston.createLogger({
    level: process.env.LOG_LEVEL || "info",
    defaultMeta: { service: "farm-supervisor-backend", env: process.env.NODE_ENV || "development" },
    format: winston.format.combine(
      winston.format.timestamp(),
      winston.format.errors({ stack: true }),
      winston.format.json(),
    ),
    transports: [new winston.transports.Console()],
  });
} else {
  logger = {
    info: (message, meta) => fallbackLog("info", message, meta),
    warn: (message, meta) => fallbackLog("warn", message, meta),
    error: (message, meta) => fallbackLog("error", message, meta),
    debug: (message, meta) => fallbackLog("info", message, meta),
  };
}

module.exports = logger;
