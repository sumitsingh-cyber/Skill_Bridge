const mongoose = require("mongoose");

const aiMetricSchema = new mongoose.Schema(
  {
    correlationId: {
      type: String,
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      index: true,
    },
    role: {
      type: String,
      enum: ["Student", "Instructor", "Admin"],
    },
    provider: {
      type: String,
      default: "gemini",
    },
    model: {
      type: String,
      default: "deterministic",
    },
    status: {
      type: String,
      enum: ["success", "failed", "quota_exceeded", "rate_limited", "cancelled"],
      default: "success",
      index: true,
    },
    latencyMs: {
      type: Number,
      default: 0,
    },
    promptTokens: {
      type: Number,
      default: 0,
    },
    completionTokens: {
      type: Number,
      default: 0,
    },
    totalTokens: {
      type: Number,
      default: 0,
    },
    toolsUsed: {
      type: [String],
      default: [],
    },
    toolFailures: {
      type: Number,
      default: 0,
    },
    ragLatencyMs: {
      type: Number,
      default: 0,
    },
    errorMessage: {
      type: String,
    },
  },
  { timestamps: true }
);

aiMetricSchema.index({ createdAt: -1 });

module.exports =
  mongoose.models.AIMetric || mongoose.model("AIMetric", aiMetricSchema);
