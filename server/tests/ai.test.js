const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const {
  getToolsForRole,
  executeTool,
  executeConfirmedAction,
} = require("../ai/toolRegistry");
const {
  evaluateMastery,
  normalizeCareerName,
  CAREER_SKILL_GRAPHS,
} = require("../ai/skillGraph");
const {
  normalizeText,
  chunkText,
  computeLocalEmbedding,
  cosineSimilarity,
} = require("../ai/ragEngine");
const AIConfirmation = require("../models/AIConfirmation");
const AuditLog = require("../models/AuditLog");

// Stub AuditLog.create for unit tests that run without a live MongoDB socket
const origAuditCreate = AuditLog.create;
AuditLog.create = async () => ({});

test.after(() => {
  AuditLog.create = origAuditCreate;
});

test("role-based tool registry isolates Student and Instructor tools", () => {
  const studentTools = getToolsForRole("Student");
  const instructorTools = getToolsForRole("Instructor");

  assert.ok(studentTools.search_courses);
  assert.ok(studentTools.generate_career_roadmap);
  assert.ok(!studentTools.create_course_draft, "Student must not have create_course_draft");
  assert.ok(!studentTools.publish_or_unpublish_course);

  assert.ok(instructorTools.create_course_draft);
  assert.ok(instructorTools.get_my_courses_and_analytics);
  assert.ok(!instructorTools.initiate_course_purchase, "Instructor must not have purchase tool");
});

test("executeTool rejects cross-role tool invocation", async () => {
  const studentUser = {
    id: new mongoose.Types.ObjectId().toString(),
    accountType: "Student",
  };

  await assert.rejects(
    () =>
      executeTool({
        toolName: "create_course_draft",
        args: { courseName: "Hack", courseDescription: "Hack desc", price: 0 },
        user: studentUser,
        correlationId: "test-corr-1",
      }),
    /Unauthorized or unknown tool/
  );
});

test("executeTool rejects invalid Zod arguments", async () => {
  const studentUser = {
    id: new mongoose.Types.ObjectId().toString(),
    accountType: "Student",
  };

  await assert.rejects(
    () =>
      executeTool({
        toolName: "search_courses",
        args: { maxPrice: -50 },
        user: studentUser,
        correlationId: "test-corr-2",
      }),
    /Invalid arguments/
  );
});

test("executeConfirmedAction blocks cross-user confirmation attempt", async () => {
  const ownerId = new mongoose.Types.ObjectId();
  const attackerId = new mongoose.Types.ObjectId();

  const origFindOne = AIConfirmation.findOne;
  AIConfirmation.findOne = async () => ({
    confirmationId: "conf_123",
    userId: ownerId,
    status: "pending",
    action: "initiate_course_purchase",
    expiresAt: new Date(Date.now() + 60_000),
  });

  try {
    const res = await executeConfirmedAction({
      confirmationId: "conf_123",
      user: { id: attackerId.toString(), accountType: "Student" },
      approve: true,
    });
    assert.equal(res.status, 403);
    assert.equal(res.success, false);
  } finally {
    AIConfirmation.findOne = origFindOne;
  }
});

test("adaptive mastery thresholds classify <50%, 50-79%, and >=80% accurately", () => {
  const low = evaluateMastery(35);
  assert.equal(low.recommendation, "foundational_revision");
  assert.equal(low.difficultyLevel, "Beginner");

  const mid = evaluateMastery(65);
  assert.equal(mid.recommendation, "additional_practice");
  assert.equal(mid.difficultyLevel, "Intermediate");

  const high = evaluateMastery(90);
  assert.equal(high.recommendation, "next_topic");
  assert.equal(high.difficultyLevel, "Advanced");
});

test("skillGraph normalizes career names and defines prerequisite DAGs", () => {
  assert.equal(normalizeCareerName("mern"), "MERN Stack Developer");
  assert.equal(normalizeCareerName("frontend"), "Frontend Developer");
  assert.ok(Object.keys(CAREER_SKILL_GRAPHS).length >= 8);
});

test("ragEngine normalizes, chunks, and computes deterministic cosine similarity", () => {
  const clean = normalizeText("Hello   world\r\n\r\n\r\nNext");
  assert.equal(clean, "Hello world\n\nNext");

  const chunks = chunkText("a ".repeat(400), { chunkSize: 200, overlap: 40 });
  assert.ok(chunks.length >= 3);

  const v1 = computeLocalEmbedding("react hooks state management");
  const v2 = computeLocalEmbedding("react hooks and state");
  const v3 = computeLocalEmbedding("kubernetes docker containers");

  assert.ok(cosineSimilarity(v1, v2) > cosineSimilarity(v1, v3));
});
