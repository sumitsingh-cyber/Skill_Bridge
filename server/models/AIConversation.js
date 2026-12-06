const mongoose = require("mongoose");

const messageSchema = new mongoose.Schema(
  {
    role: {
      type: String,
      enum: ["user", "assistant", "tool"],
      required: true,
    },
    content: {
      type: String,
      default: "",
    },
    toolName: {
      type: String,
    },
    toolArgs: {
      type: mongoose.Schema.Types.Mixed,
    },
    toolResult: {
      type: mongoose.Schema.Types.Mixed,
    },
    uiCards: {
      type: [mongoose.Schema.Types.Mixed],
      default: undefined,
    },
    confirmationId: {
      type: String,
    },
  },
  { timestamps: true, _id: false }
);

const aiConversationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    role: {
      type: String,
      enum: ["Student", "Instructor", "Admin"],
      required: true,
    },
    title: {
      type: String,
      default: "New AI Session",
      trim: true,
    },
    summary: {
      type: String,
      default: "",
    },
    messages: {
      type: [messageSchema],
      default: [],
    },
    totalTokensUsed: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true }
);

aiConversationSchema.index({ userId: 1, updatedAt: -1 });

module.exports =
  mongoose.models.AIConversation ||
  mongoose.model("AIConversation", aiConversationSchema);
