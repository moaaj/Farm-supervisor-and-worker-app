class CircuitBreaker {
  constructor({
    failureThreshold = Number(process.env.CB_FAILURE_THRESHOLD || 4),
    cooldownMs = Number(process.env.CB_COOLDOWN_MS || 30000),
    successThreshold = Number(process.env.CB_SUCCESS_THRESHOLD || 2),
  } = {}) {
    this.failureThreshold = failureThreshold;
    this.cooldownMs = cooldownMs;
    this.successThreshold = successThreshold;
    this.state = "CLOSED";
    this.failureCount = 0;
    this.successCount = 0;
    this.nextTryAt = 0;
  }

  canRequest() {
    if (this.state === "OPEN") {
      if (Date.now() >= this.nextTryAt) {
        this.state = "HALF_OPEN";
        this.successCount = 0;
        return true;
      }
      return false;
    }
    return true;
  }

  onSuccess() {
    if (this.state === "HALF_OPEN") {
      this.successCount += 1;
      if (this.successCount >= this.successThreshold) {
        this.state = "CLOSED";
        this.failureCount = 0;
        this.successCount = 0;
      }
      return;
    }
    this.failureCount = 0;
  }

  onFailure() {
    this.failureCount += 1;
    if (this.failureCount >= this.failureThreshold) {
      this.state = "OPEN";
      this.nextTryAt = Date.now() + this.cooldownMs;
    }
  }

  async fire(action) {
    if (!this.canRequest()) {
      const err = new Error("Circuit is open");
      err.code = "CIRCUIT_OPEN";
      throw err;
    }
    try {
      const result = await action();
      this.onSuccess();
      return result;
    } catch (err) {
      this.onFailure();
      throw err;
    }
  }

  snapshot() {
    return {
      state: this.state,
      failureCount: this.failureCount,
      successCount: this.successCount,
      nextTryAt: this.nextTryAt || null,
    };
  }
}

module.exports = CircuitBreaker;
