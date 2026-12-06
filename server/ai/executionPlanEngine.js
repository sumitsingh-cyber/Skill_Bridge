const crypto = require("crypto");
const AIExecutionPlan = require("../models/AIExecutionPlan");
const { executeTool } = require("./toolRegistry");

const resolveContextPlaceholders = (value, contextData = {}) => {
  if (typeof value === "string") {
    if (value.startsWith("$context.")) {
      const key = value.slice("$context.".length);
      return contextData[key] !== undefined ? contextData[key] : value;
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => resolveContextPlaceholders(item, contextData));
  }
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = resolveContextPlaceholders(v, contextData);
    }
    return out;
  }
  return value;
};

const createExecutionPlan = async ({
  user,
  conversationId,
  originalInstruction,
  title,
  summary,
  steps,
  requiresApproval = true,
}) => {
  const planId = `plan_${crypto.randomBytes(10).toString("hex")}`;
  const normalizedSteps = (steps || []).map((s, idx) => ({
    stepIndex: idx,
    title: s.title || s.toolName,
    toolName: s.toolName,
    args: s.args || {},
    dependsOn: s.dependsOn || [],
    requiresSeparateConfirmation: Boolean(s.requiresSeparateConfirmation),
    status: "pending",
  }));

  const plan = await AIExecutionPlan.create({
    planId,
    userId: user.id,
    role: user.accountType,
    conversationId: conversationId || undefined,
    originalInstruction,
    title: title || "Execution Plan",
    summary: summary || "",
    status: requiresApproval ? "waiting_approval" : "pending",
    currentStepIndex: 0,
    steps: normalizedSteps,
    contextData: {},
  });

  return plan;
};

const executePlan = async ({ planId, user, startFromIndex = null }) => {
  const plan = await AIExecutionPlan.findOne({ planId });
  if (!plan) {
    return { status: 404, success: false, message: "Execution plan not found or expired." };
  }
  if (String(plan.userId) !== String(user.id)) {
    return { status: 403, success: false, message: "Not authorized to execute this plan." };
  }
  if (plan.status === "cancelled") {
    return { status: 400, success: false, message: "This plan was cancelled." };
  }
  if (plan.status === "completed") {
    return { status: 200, success: true, plan };
  }

  plan.status = "running";
  await plan.save();

  const correlationId = crypto.randomUUID();
  const startIdx = startFromIndex !== null ? startFromIndex : plan.currentStepIndex || 0;
  const collectedFrontendActions = [];
  const collectedSyncEvents = new Set(plan.syncEvents || []);

  for (let i = startIdx; i < plan.steps.length; i++) {
    // Re-check DB status in case user paused or cancelled concurrently
    const fresh = await AIExecutionPlan.findOne({ planId }).select("status").lean();
    if (fresh?.status === "paused" || fresh?.status === "cancelled") {
      return { status: 200, success: true, plan: await AIExecutionPlan.findOne({ planId }).lean() };
    }

    const step = plan.steps[i];
    if (step.status === "completed" || step.status === "skipped") {
      continue;
    }

    // Dependency check
    const unmetDep = (step.dependsOn || []).find(
      (depIdx) => plan.steps[depIdx]?.status !== "completed"
    );
    if (unmetDep !== undefined) {
      step.status = "failed";
      step.error = `Dependency step ${unmetDep + 1} did not complete.`;
      plan.status = "failed";
      plan.currentStepIndex = i;
      await plan.save();
      return { status: 200, success: false, plan: plan.toObject(), message: step.error };
    }

    step.status = "running";
    step.startedAt = new Date();
    step.error = undefined;
    plan.currentStepIndex = i;
    await plan.save();

    try {
      const resolvedArgs = resolveContextPlaceholders(step.args || {}, plan.contextData || {});
      const result = await executeTool({
        toolName: step.toolName,
        args: resolvedArgs,
        user,
        conversationId: plan.conversationId,
        correlationId,
      });

      // Capture outputs into plan.contextData for downstream steps
      if (result?.courseId) plan.contextData.courseId = result.courseId;
      if (result?.sectionId) plan.contextData.sectionId = result.sectionId;
      if (Array.isArray(result?.sectionIds) && result.sectionIds.length > 0) {
        plan.contextData.sectionIds = result.sectionIds;
        plan.contextData.lastSectionId = result.sectionIds[result.sectionIds.length - 1];
      }
      if (result?.frontendAction) {
        collectedFrontendActions.push(result.frontendAction);
        if (!Array.isArray(plan.frontendActions)) plan.frontendActions = [];
        plan.frontendActions.push(result.frontendAction);
      }
      if (Array.isArray(result?.frontendActions)) {
        if (!Array.isArray(plan.frontendActions)) plan.frontendActions = [];
        result.frontendActions.forEach((a) => {
          collectedFrontendActions.push(a);
          plan.frontendActions.push(a);
        });
      }
      if (Array.isArray(result?.syncEvents)) {
        result.syncEvents.forEach((e) => collectedSyncEvents.add(e));
      }

      if (result?.requiresUserInput) {
        step.status = "waiting_input";
        step.result = result;
        plan.status = "waiting_input";
        plan.syncEvents = [...collectedSyncEvents];
        await plan.save();
        return { status: 200, success: true, plan: plan.toObject(), frontendActions: collectedFrontendActions, syncEvents: [...collectedSyncEvents] };
      }

      if (result?.requiresConfirmation) {
        step.status = "waiting_approval";
        step.result = result;
        plan.status = "waiting_approval";
        plan.syncEvents = [...collectedSyncEvents];
        await plan.save();
        return {
          status: 200,
          success: true,
          plan: plan.toObject(),
          pendingConfirmation: result,
          frontendActions: collectedFrontendActions,
          syncEvents: [...collectedSyncEvents],
        };
      }

      step.status = "completed";
      step.result = result;
      step.completedAt = new Date();
      plan.markModified("contextData");
      await plan.save();
    } catch (err) {
      step.status = "failed";
      step.error = err.message || "Step execution failed";
      plan.status = "failed";
      plan.syncEvents = [...collectedSyncEvents];
      await plan.save();
      return {
        status: 200,
        success: false,
        plan: plan.toObject(),
        frontendActions: collectedFrontendActions,
        syncEvents: [...collectedSyncEvents],
        message: step.error,
      };
    }
  }

  plan.status = "completed";
  plan.syncEvents = [...collectedSyncEvents];
  await plan.save();

  return {
    status: 200,
    success: true,
    plan: plan.toObject(),
    frontendActions: collectedFrontendActions,
    syncEvents: [...collectedSyncEvents],
  };
};

const updatePlanStatus = async ({ planId, user, action }) => {
  const plan = await AIExecutionPlan.findOne({ planId });
  if (!plan || String(plan.userId) !== String(user.id)) {
    return { status: 404, success: false, message: "Plan not found." };
  }

  if (action === "pause") {
    plan.status = "paused";
    await plan.save();
    return { status: 200, success: true, plan: plan.toObject() };
  }

  if (action === "cancel") {
    plan.status = "cancelled";
    plan.steps.forEach((s) => {
      if (s.status === "pending" || s.status === "waiting_approval" || s.status === "waiting_input") {
        s.status = "cancelled";
      }
    });
    await plan.save();
    return { status: 200, success: true, plan: plan.toObject() };
  }

  if (action === "resume" || action === "retry") {
    const failedIdx = plan.steps.findIndex((s) => s.status === "failed" || s.status === "waiting_input");
    const targetIdx = failedIdx >= 0 ? failedIdx : plan.currentStepIndex || 0;
    if (plan.steps[targetIdx]) {
      plan.steps[targetIdx].status = "pending";
      plan.steps[targetIdx].error = undefined;
    }
    await plan.save();
    return executePlan({ planId, user, startFromIndex: targetIdx });
  }

  return { status: 400, success: false, message: "Unsupported plan action." };
};

module.exports = {
  createExecutionPlan,
  executePlan,
  updatePlanStatus,
};
