const mongoose = require("mongoose");
const AIMetric = require("../models/AIMetric");
const AIConfirmation = require("../models/AIConfirmation");
const AuditLog = require("../models/AuditLog");

exports.getHealth = async (_req, res) => {
  return res.status(200).json({
    success: true,
    status: "ok",
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
};

exports.getReadiness = async (_req, res) => {
  const dbReady = mongoose.connection.readyState === 1;
  return res.status(dbReady ? 200 : 503).json({
    success: dbReady,
    status: dbReady ? "ready" : "not_ready",
    database: dbReady ? "connected" : "disconnected",
  });
};

exports.getAIMetricsSummary = async (_req, res) => {
  try {
    const [metrics, confirmations, recentAuditLogs] = await Promise.all([
      AIMetric.find({}).sort({ createdAt: -1 }).limit(500).lean(),
      AIConfirmation.aggregate([
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]),
      AuditLog.find({}).sort({ createdAt: -1 }).limit(25).select("-details").lean(),
    ]);

    const totalRequests = metrics.length;
    const successfulRequests = metrics.filter((m) => m.status === "success").length;
    const failedRequests = metrics.filter((m) => m.status === "failed").length;
    const quotaErrors = metrics.filter((m) => m.status === "quota_exceeded").length;

    const latencies = metrics.map((m) => m.latencyMs || 0).sort((a, b) => a - b);
    const p50LatencyMs = latencies.length ? latencies[Math.floor(latencies.length * 0.5)] : 0;
    const p95LatencyMs = latencies.length ? latencies[Math.floor(latencies.length * 0.95)] : 0;
    const avgLatencyMs = latencies.length
      ? Math.round(latencies.reduce((s, v) => s + v, 0) / latencies.length)
      : 0;

    const totalTokens = metrics.reduce((s, m) => s + (m.totalTokens || 0), 0);
    const totalToolFailures = metrics.reduce((s, m) => s + (m.toolFailures || 0), 0);

    const confirmationStats = confirmations.reduce((acc, c) => {
      acc[c._id] = c.count;
      return acc;
    }, {});

    return res.status(200).json({
      success: true,
      data: {
        totalRequests,
        successfulRequests,
        failedRequests,
        quotaErrors,
        avgLatencyMs,
        p50LatencyMs,
        p95LatencyMs,
        totalTokens,
        totalToolFailures,
        confirmationStats,
        recentAuditLogs,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to fetch AI observability metrics",
    });
  }
};
