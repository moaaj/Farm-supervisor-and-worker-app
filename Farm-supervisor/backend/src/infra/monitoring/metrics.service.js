const histogram = [];
const counters = {
  requestsTotal: 0,
  errorsTotal: 0,
  queueEnqueuedTotal: 0,
  queueProcessedTotal: 0,
  queueFailedTotal: 0,
  queueDeadLetterTotal: 0,
};

const byRoute = new Map();
const MAX_HISTOGRAM_SAMPLES = 5000;

function incCounter(name, value = 1) {
  counters[name] = (counters[name] || 0) + value;
}

function getOrCreateRouteKey(endpoint) {
  const key = endpoint || "unknown";
  if (!byRoute.has(key)) {
    byRoute.set(key, { count: 0, errors: 0, totalLatencyMs: 0 });
  }
  return byRoute.get(key);
}

function recordRequest({ endpoint, latencyMs, statusCode }) {
  incCounter("requestsTotal", 1);
  if (statusCode >= 400) incCounter("errorsTotal", 1);

  const routeStats = getOrCreateRouteKey(endpoint);
  routeStats.count += 1;
  routeStats.totalLatencyMs += Number(latencyMs || 0);
  if (statusCode >= 400) routeStats.errors += 1;

  histogram.push(Number(latencyMs || 0));
  if (histogram.length > MAX_HISTOGRAM_SAMPLES) histogram.shift();
}

function recordError() {
  incCounter("errorsTotal", 1);
}

function recordQueueEvent(type) {
  if (type === "enqueued") incCounter("queueEnqueuedTotal", 1);
  if (type === "processed") incCounter("queueProcessedTotal", 1);
  if (type === "failed") incCounter("queueFailedTotal", 1);
  if (type === "dead-letter") incCounter("queueDeadLetterTotal", 1);
}

function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((p / 100) * sorted.length)));
  return sorted[idx];
}

function getSnapshot() {
  const reqs = counters.requestsTotal || 0;
  const errs = counters.errorsTotal || 0;
  const avgLatencyMs = reqs ? Number((histogram.reduce((a, b) => a + b, 0) / histogram.length).toFixed(2)) : 0;
  return {
    counters: { ...counters },
    rates: {
      errorRate: reqs ? Number((errs / reqs).toFixed(4)) : 0,
    },
    latency: {
      averageMs: avgLatencyMs,
      p95Ms: percentile(histogram, 95),
      p99Ms: percentile(histogram, 99),
      samples: histogram.length,
    },
    routes: Object.fromEntries(byRoute.entries()),
    updatedAt: new Date().toISOString(),
  };
}

module.exports = {
  recordRequest,
  recordError,
  recordQueueEvent,
  getSnapshot,
};
