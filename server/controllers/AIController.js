const AIConversation = require("../models/AIConversation");
const AIExecutionPlan = require("../models/AIExecutionPlan");
const { runAgentTurn } = require("../ai/orchestrator");
const { executeConfirmedAction } = require("../ai/toolRegistry");
const { executePlan, updatePlanStatus } = require("../ai/executionPlanEngine");

exports.chat = async (req, res) => {
  const controller = new AbortController();
  req.on("close", () => {
    if (!res.writableEnded) controller.abort();
  });

  try {
    const { message, conversationId } = req.body;
    if (!message || !String(message).trim()) {
      return res.status(400).json({
        success: false,
        message: "Message is required",
      });
    }

    const result = await runAgentTurn({
      user: req.user,
      message: String(message).trim(),
      conversationId,
      signal: controller.signal,
    });

    return res.status(result.status || 200).json(result);
  } catch (error) {
    console.error("AI chat error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Failed to process AI request",
    });
  }
};

exports.confirmAction = async (req, res) => {
  try {
    const { confirmationId, approve } = req.body;
    if (!confirmationId) {
      return res.status(400).json({
        success: false,
        message: "confirmationId is required",
      });
    }

    const result = await executeConfirmedAction({
      confirmationId,
      user: req.user,
      approve: Boolean(approve),
    });

    return res.status(result.status || 200).json(result);
  } catch (error) {
    console.error("AI confirm error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Failed to process confirmation",
    });
  }
};

exports.getConversations = async (req, res) => {
  try {
    const conversations = await AIConversation.find({ userId: req.user.id })
      .select("title role updatedAt createdAt totalTokensUsed")
      .sort({ updatedAt: -1 })
      .limit(20)
      .lean();

    return res.status(200).json({
      success: true,
      data: conversations,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to load conversations",
    });
  }
};

exports.getConversationById = async (req, res) => {
  try {
    const conv = await AIConversation.findById(req.params.id).lean();
    if (!conv || String(conv.userId) !== String(req.user.id)) {
      return res.status(404).json({
        success: false,
        message: "Conversation not found",
      });
    }

    return res.status(200).json({
      success: true,
      data: conv,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to load conversation",
    });
  }
};

exports.deleteConversation = async (req, res) => {
  try {
    const conv = await AIConversation.findOneAndDelete({
      _id: req.params.id,
      userId: req.user.id,
    });
    if (!conv) {
      return res.status(404).json({
        success: false,
        message: "Conversation not found",
      });
    }
    return res.status(200).json({
      success: true,
      message: "Conversation deleted",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to delete conversation",
    });
  }
};

exports.getExecutionPlans = async (req, res) => {
  try {
    const plans = await AIExecutionPlan.find({ userId: req.user.id })
      .sort({ updatedAt: -1 })
      .limit(10)
      .lean();
    return res.status(200).json({ success: true, data: plans });
  } catch {
    return res.status(500).json({ success: false, message: "Failed to fetch execution plans" });
  }
};

exports.approveAndExecutePlan = async (req, res) => {
  try {
    const { planId } = req.params;
    const result = await executePlan({ planId, user: req.user });
    return res.status(result.status || 200).json(result);
  } catch (error) {
    return res.status(500).json({ success: false, message: "Plan execution failed" });
  }
};

exports.controlExecutionPlan = async (req, res) => {
  try {
    const { planId } = req.params;
    const { action } = req.body;
    const result = await updatePlanStatus({ planId, user: req.user, action });
    return res.status(result.status || 200).json(result);
  } catch {
    return res.status(500).json({ success: false, message: "Failed to update plan status" });
  }
};
