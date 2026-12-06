const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const {
  INSTRUCTOR_TOOLS,
  executeTool,
} = require("../ai/toolRegistry");
const {
  createExecutionPlan,
  executePlan,
  updatePlanStatus,
} = require("../ai/executionPlanEngine");
const AIExecutionPlan = require("../models/AIExecutionPlan");
const AuditLog = require("../models/AuditLog");
const Course = require("../models/Course");

const origAuditCreate = AuditLog.create;
AuditLog.create = async () => ({});

test.after(() => {
  AuditLog.create = origAuditCreate;
});

test("INSTRUCTOR_TOOLS exposes complete navigation, profile, course, analytics, and account tools", () => {
  const expectedTools = [
    "navigate_dashboard",
    "get_my_profile",
    "update_my_profile",
    "request_profile_picture_upload",
    "get_my_courses_and_analytics",
    "compare_owned_courses",
    "list_categories",
    "search_owned_courses",
    "create_course_draft",
    "update_course_information",
    "create_course_section",
    "update_course_section",
    "create_course_lesson",
    "request_resource_upload",
    "publish_or_unpublish_course",
    "request_course_deletion",
    "open_password_change_form",
    "request_logout_confirmation",
    "request_account_deletion_review",
  ];
  for (const name of expectedTools) {
    assert.ok(INSTRUCTOR_TOOLS[name], `Missing instructor tool: ${name}`);
  }
});

test("navigate_dashboard returns allowlisted frontendAction for safe routes", async () => {
  const instructor = {
    id: new mongoose.Types.ObjectId().toString(),
    accountType: "Instructor",
  };

  const res = await executeTool({
    toolName: "navigate_dashboard",
    args: { destination: "settings" },
    user: instructor,
    correlationId: "nav-1",
  });
  assert.equal(res.navigated, true);
  assert.deepEqual(res.frontendAction, {
    type: "NAVIGATE",
    path: "/dashboard/settings",
  });

  const backRes = await executeTool({
    toolName: "navigate_dashboard",
    args: { destination: "back" },
    user: instructor,
    correlationId: "nav-2",
  });
  assert.deepEqual(backRes.frontendAction, { type: "NAVIGATE_BACK" });
});

test("navigate_dashboard blocks edit_course for another instructor's course", async () => {
  const ownerId = new mongoose.Types.ObjectId();
  const attackerId = new mongoose.Types.ObjectId();

  const origFindById = Course.findById;
  Course.findById = async () => ({
    _id: new mongoose.Types.ObjectId(),
    instructor: ownerId,
    courseName: "Private Course",
  });

  try {
    await assert.rejects(
      () =>
        executeTool({
          toolName: "navigate_dashboard",
          args: { destination: "edit_course", courseId: new mongoose.Types.ObjectId().toString() },
          user: { id: attackerId.toString(), accountType: "Instructor" },
          correlationId: "nav-3",
        }),
      /Forbidden/
    );
  } finally {
    Course.findById = origFindById;
  }
});

test("open_password_change_form navigates to settings without accepting credentials", async () => {
  const instructor = {
    id: new mongoose.Types.ObjectId().toString(),
    accountType: "Instructor",
  };
  const res = await executeTool({
    toolName: "open_password_change_form",
    args: {},
    user: instructor,
    correlationId: "pwd-1",
  });
  assert.equal(res.frontendAction.path, "/dashboard/settings");
  assert.match(res.message, /never in chat/i);
});

test("executionPlanEngine blocks cross-user plan approval", async () => {
  const ownerId = new mongoose.Types.ObjectId();
  const attackerId = new mongoose.Types.ObjectId();

  const origFindOne = AIExecutionPlan.findOne;
  AIExecutionPlan.findOne = async () => ({
    planId: "plan_abc",
    userId: ownerId,
    status: "waiting_approval",
    steps: [],
  });

  try {
    const res = await executePlan({
      planId: "plan_abc",
      user: { id: attackerId.toString(), accountType: "Instructor" },
    });
    assert.equal(res.status, 403);
    assert.equal(res.success, false);
  } finally {
    AIExecutionPlan.findOne = origFindOne;
  }
});

test("executionPlanEngine executes multi-step plan and supports cancel", async () => {
  const instructorId = new mongoose.Types.ObjectId();
  let savedPlan = null;

  const origCreate = AIExecutionPlan.create;
  const origFindOne = AIExecutionPlan.findOne;

  AIExecutionPlan.create = async (doc) => {
    savedPlan = {
      frontendActions: [],
      syncEvents: [],
      contextData: {},
      ...doc,
      markModified() {},
      toObject() {
        return { ...this };
      },
      async save() {
        return this;
      },
    };
    return savedPlan;
  };

  AIExecutionPlan.findOne = () => ({
    select: () => ({ lean: async () => savedPlan }),
    then: (resolve) => resolve(savedPlan),
  });

  try {
    const plan = await createExecutionPlan({
      user: { id: instructorId.toString(), accountType: "Instructor" },
      originalInstruction: "Open settings then open password form",
      title: "Settings Navigation",
      summary: "Navigate to settings",
      steps: [
        { title: "Open settings", toolName: "navigate_dashboard", args: { destination: "settings" } },
        { title: "Open password form", toolName: "open_password_change_form", args: {} },
      ],
    });
    assert.equal(plan.status, "waiting_approval");
    assert.equal(plan.steps.length, 2);

    const execRes = await executePlan({
      planId: plan.planId,
      user: { id: instructorId.toString(), accountType: "Instructor" },
    });
    assert.equal(execRes.success, true);
    assert.equal(execRes.plan.status, "completed");
    assert.equal(execRes.plan.steps[0].status, "completed");
    assert.equal(execRes.plan.steps[1].status, "completed");
    assert.equal(execRes.frontendActions.length, 2);

    const cancelRes = await updatePlanStatus({
      planId: plan.planId,
      user: { id: instructorId.toString(), accountType: "Instructor" },
      action: "cancel",
    });
    assert.equal(cancelRes.plan.status, "cancelled");
  } finally {
    AIExecutionPlan.create = origCreate;
    AIExecutionPlan.findOne = origFindOne;
  }
});
