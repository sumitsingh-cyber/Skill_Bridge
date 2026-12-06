const mongoose = require("mongoose");

const planStepSchema = new mongoose.Schema(
  {
    stepIndex: { type: Number, required: true },
    title: { type: String, required: true },
    toolName: { type: String, required: true },
    args: { type: mongoose.Schema.Types.Mixed, default: {} },
    dependsOn: { type: [Number], default: [] },
    requiresSeparateConfirmation: { type: Boolean, default: false },
    status: {
      type: String,
      enum: [
        "pending",
        "waiting_approval",
        "waiting_input",
        "running",
        "completed",
        "failed",
        "skipped",
        "cancelled",
      ],
      default: "pending",
    },
    result: { type: mongoose.Schema.Types.Mixed },
    error: { type: String },
    startedAt: { type: Date },
    completedAt: { type: Date },
  },
  { _id: false }
);

const aiExecutionPlanSchema = new mongoose.Schema(
  {
    planId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    role: {
      type: String,
      enum: ["Instructor", "Student", "Admin"],
      required: true,
    },
    conversationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AIConversation",
    },
    originalInstruction: { type: String, required: true },
    title: { type: String, required: true },
    summary: { type: String, default: "" },
    status: {
      type: String,
      enum: [
        "pending",
        "waiting_approval",
        "waiting_input",
        "running",
        "paused",
        "completed",
        "failed",
        "cancelled",
      ],
      default: "waiting_approval",
      index: true,
    },
    currentStepIndex: { type: Number, default: 0 },
    steps: { type: [planStepSchema], default: [] },
    contextData: { type: mongoose.Schema.Types.Mixed, default: {} },
    frontendActions: { type: [mongoose.Schema.Types.Mixed], default: [] },
    syncEvents: { type: [String], default: [] },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 2 * 60 * 60 * 1000),
    },
  },
  { timestamps: true }
);

aiExecutionPlanSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
aiExecutionPlanSchema.index({ userId: 1, updatedAt: -1 });

module.exports =
  mongoose.models.AIExecutionPlan ||
  mongoose.model("AIExecutionPlan", aiExecutionPlanSchema);
