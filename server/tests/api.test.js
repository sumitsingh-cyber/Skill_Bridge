const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const mongoose = require("mongoose");

const { createRateLimiter } = require("../middlewares/rateLimiter");
const { isStudent, isInstructor, isAdmin } = require("../middlewares/auth");
const {
  getRazorpayKeyId,
  getRazorpayKeySecret,
  getRazorpayWebhookSecret,
} = require("../config/razorpay");
const Payment = require("../models/Payment");
const RatingAndReview = require("../models/RatingAndReview");
const PaymentsController = require("../controllers/Payments");
const CourseController = require("../controllers/Course");

const mockRes = () => {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(k, v) {
      this.headers[k] = v;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
};

test("rateLimiter blocks requests exceeding max within window", () => {
  const limiter = createRateLimiter({
    windowMs: 60_000,
    max: 2,
    message: "Limited",
  });
  let nextCalls = 0;
  const next = () => {
    nextCalls += 1;
  };
  const req = { ip: "127.0.0.1", headers: {} };

  limiter(req, mockRes(), next);
  limiter(req, mockRes(), next);
  const res3 = mockRes();
  limiter(req, res3, next);

  assert.equal(nextCalls, 2);
  assert.equal(res3.statusCode, 429);
  assert.equal(res3.body.success, false);
  assert.equal(res3.body.message, "Limited");
});

test("role middlewares enforce Student, Instructor, and Admin roles", async () => {
  const studentReq = { user: { accountType: "Student" } };
  const instructorReq = { user: { accountType: "Instructor" } };
  const adminReq = { user: { accountType: "Admin" } };

  let passed = false;
  await isStudent(studentReq, mockRes(), () => {
    passed = true;
  });
  assert.equal(passed, true);

  const forbiddenRes = mockRes();
  await isInstructor(studentReq, forbiddenRes, () => {
    assert.fail("Student must not pass isInstructor");
  });
  assert.equal(forbiddenRes.statusCode, 403);

  passed = false;
  await isInstructor(instructorReq, mockRes(), () => {
    passed = true;
  });
  assert.equal(passed, true);

  passed = false;
  await isAdmin(adminReq, mockRes(), () => {
    passed = true;
  });
  assert.equal(passed, true);
});

test("razorpay config supports both RAZORPAY_KEY_ID and legacy RAZORPAY_KEY", () => {
  const prevId = process.env.RAZORPAY_KEY_ID;
  const prevLegacy = process.env.RAZORPAY_KEY;
  const prevSecret = process.env.RAZORPAY_KEY_SECRET;
  const prevWebhook = process.env.RAZORPAY_WEBHOOK_SECRET;

  process.env.RAZORPAY_KEY_ID = "rzp_test_new";
  process.env.RAZORPAY_KEY_SECRET = "secret_new";
  process.env.RAZORPAY_WEBHOOK_SECRET = "whsec_test";
  assert.equal(getRazorpayKeyId(), "rzp_test_new");
  assert.equal(getRazorpayKeySecret(), "secret_new");
  assert.equal(getRazorpayWebhookSecret(), "whsec_test");

  delete process.env.RAZORPAY_KEY_ID;
  process.env.RAZORPAY_KEY = "rzp_test_legacy";
  assert.equal(getRazorpayKeyId(), "rzp_test_legacy");

  if (prevId !== undefined) process.env.RAZORPAY_KEY_ID = prevId;
  else delete process.env.RAZORPAY_KEY_ID;
  if (prevLegacy !== undefined) process.env.RAZORPAY_KEY = prevLegacy;
  else delete process.env.RAZORPAY_KEY;
  if (prevSecret !== undefined) process.env.RAZORPAY_KEY_SECRET = prevSecret;
  else delete process.env.RAZORPAY_KEY_SECRET;
  if (prevWebhook !== undefined) process.env.RAZORPAY_WEBHOOK_SECRET = prevWebhook;
  else delete process.env.RAZORPAY_WEBHOOK_SECRET;
});

test("RatingAndReview schema includes course reference and rating bounds", () => {
  const coursePath = RatingAndReview.schema.path("course");
  assert.ok(coursePath, "RatingAndReview schema must define course field");
  assert.equal(coursePath.options.required, true);

  const ratingPath = RatingAndReview.schema.path("rating");
  assert.equal(ratingPath.options.min, 1);
  assert.equal(ratingPath.options.max, 5);
});

test("Payment schema defines required Razorpay order fields", () => {
  assert.ok(Payment.schema.path("razorpayOrderId"));
  assert.ok(Payment.schema.path("razorpayPaymentId"));
  assert.ok(Payment.schema.path("webhookEvents"));
  assert.ok(Payment.schema.path("enrolled"));
});

test("razorpayWebhook rejects invalid signature", async () => {
  const prev = process.env.RAZORPAY_WEBHOOK_SECRET;
  process.env.RAZORPAY_WEBHOOK_SECRET = "test_webhook_secret";

  const payload = JSON.stringify({ event: "payment.captured" });
  const req = {
    headers: { "x-razorpay-signature": "invalid_sig" },
    rawBody: Buffer.from(payload, "utf8"),
    body: JSON.parse(payload),
  };
  const res = mockRes();

  await PaymentsController.razorpayWebhook(req, res);
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.success, false);

  if (prev !== undefined) process.env.RAZORPAY_WEBHOOK_SECRET = prev;
  else delete process.env.RAZORPAY_WEBHOOK_SECRET;
});

test("razorpayWebhook accepts valid HMAC signature when order is unknown", async () => {
  const prev = process.env.RAZORPAY_WEBHOOK_SECRET;
  process.env.RAZORPAY_WEBHOOK_SECRET = "test_webhook_secret";

  const payload = JSON.stringify({ event: "payment.captured", payload: {} });
  const rawBody = Buffer.from(payload, "utf8");
  const sig = crypto
    .createHmac("sha256", "test_webhook_secret")
    .update(rawBody)
    .digest("hex");

  const req = {
    headers: { "x-razorpay-signature": sig },
    rawBody,
    body: JSON.parse(payload),
  };
  const res = mockRes();

  await PaymentsController.razorpayWebhook(req, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.received, true);

  if (prev !== undefined) process.env.RAZORPAY_WEBHOOK_SECRET = prev;
  else delete process.env.RAZORPAY_WEBHOOK_SECRET;
});

test("createCourse rejects negative price and accepts missing courseId cleanly in getCourseDetails", async () => {
  const res1 = mockRes();
  await CourseController.createCourse(
    {
      body: {
        courseName: "Test",
        courseDescription: "Desc",
        price: -10,
        category: new mongoose.Types.ObjectId().toString(),
      },
      files: { thumbnailImage: { size: 100, mimetype: "image/png" } },
      user: { id: new mongoose.Types.ObjectId().toString() },
    },
    res1
  );
  assert.equal(res1.statusCode, 400);

  const res2 = mockRes();
  await CourseController.getCourseDetails({ body: { courseId: "bad-id" } }, res2);
  assert.equal(res2.statusCode, 400);
});
