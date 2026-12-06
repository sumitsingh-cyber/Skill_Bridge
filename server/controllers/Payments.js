const {
  getInstance,
  getRazorpayKeyId,
  getRazorpayKeySecret,
  getRazorpayWebhookSecret,
} = require("../config/razorpay");
const Course = require("../models/Course");
const Payment = require("../models/Payment");
const crypto = require("crypto");
const User = require("../models/User");
const mailSender = require("../utils/mailSender");
const mongoose = require("mongoose");
const CourseProgress = require("../models/CourseProgress");

const { courseEnrollmentEmail } = require("../mail/templates/courseEnrollmentEmail");
const { paymentSuccessEmail } = require("../mail/templates/paymentSuccessEmail");

const timingSafeHexEqual = (a, b) => {
  if (!a || !b || typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
};

/* ================= CAPTURE PAYMENT ================= */
exports.capturePayment = async (req, res) => {
  try {
    const { courses } = req.body;
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    if (!courses || !Array.isArray(courses) || courses.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Please provide valid course IDs",
      });
    }

    const uniqueCourses = [...new Set(courses.map((id) => String(id)))];
    let totalAmount = 0;

    for (const courseId of uniqueCourses) {
      if (!mongoose.Types.ObjectId.isValid(courseId)) {
        return res.status(400).json({
          success: false,
          message: `Invalid course ID: ${courseId}`,
        });
      }

      const course = await Course.findById(courseId);

      if (!course) {
        return res.status(404).json({
          success: false,
          message: "Course not found",
        });
      }

      if (course.status !== "Published") {
        return res.status(400).json({
          success: false,
          message: `Course "${course.courseName}" is not available for purchase`,
        });
      }

      const alreadyEnrolled = (course.studentsEnrolled || []).some(
        (id) => id.toString() === userId.toString()
      );

      if (alreadyEnrolled) {
        return res.status(400).json({
          success: false,
          message: "You are already enrolled in this course",
        });
      }

      totalAmount += Number(course.price) || 0;
    }

    // Handle free courses — direct enrollment, no payment
    if (totalAmount === 0) {
      await enrollStudents(uniqueCourses, userId);
      return res.status(200).json({
        success: true,
        isFreeCourse: true,
        message: "Enrolled in course successfully",
      });
    }

    const keyId = getRazorpayKeyId();
    const keySecret = getRazorpayKeySecret();
    if (!keyId || !keySecret) {
      return res.status(503).json({
        success: false,
        message:
          "Payment is not configured on the server. Please contact the administrator.",
      });
    }

    const amountInPaise = Math.round(totalAmount * 100);
    const receipt = `rcpt_${Date.now()}_${String(userId).slice(-6)}`;

    let order;
    try {
      order = await getInstance().orders.create({
        amount: amountInPaise,
        currency: "INR",
        receipt,
        notes: {
          userId: String(userId),
          courses: JSON.stringify(uniqueCourses),
        },
      });
    } catch (rzpError) {
      const statusCode = rzpError?.statusCode;
      const description = rzpError?.error?.description || rzpError.message;
      console.error("Razorpay order creation failed:", statusCode, description);
      const isAuthFailure = statusCode === 401;
      return res.status(502).json({
        success: false,
        message:
          isAuthFailure && process.env.NODE_ENV !== "production"
            ? "Razorpay authentication failed (401). Update RAZORPAY_KEY and RAZORPAY_SECRET in server/.env with valid Razorpay Test Mode keys."
            : "Payment gateway error. Please try again later.",
      });
    }

    await Payment.create({
      userId,
      courses: uniqueCourses,
      razorpayOrderId: order.id,
      amount: order.amount,
      currency: order.currency || "INR",
      receipt,
      status: "created",
    });

    return res.status(200).json({
      success: true,
      message: order,
      keyId,
    });
  } catch (error) {
    console.error("capturePayment error:", error);
    return res.status(500).json({
      success: false,
      message: error?.message || "Could not initiate payment",
    });
  }
};

/* ================= VERIFY PAYMENT ================= */
exports.verifyPayment = async (req, res) => {
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    } = req.body;

    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({
        success: false,
        message: "Payment data missing",
      });
    }

    const razorpaySecret = getRazorpayKeySecret();
    if (!razorpaySecret) {
      console.error("CRITICAL: RAZORPAY_KEY_SECRET is not set");
      return res.status(500).json({
        success: false,
        message: "Payment verification configuration error.",
      });
    }

    // Look up the server-side Payment record bound to this order and user
    const paymentRecord = await Payment.findOne({
      razorpayOrderId: razorpay_order_id,
      userId,
    });

    if (!paymentRecord) {
      return res.status(404).json({
        success: false,
        message: "Payment order not found for this user.",
      });
    }

    // Idempotency: already verified & enrolled
    if (paymentRecord.status === "paid" && paymentRecord.enrolled) {
      return res.status(200).json({
        success: true,
        message: "Payment already verified and course enrolled",
      });
    }

    // Server-side HMAC signature verification
    const body = `${razorpay_order_id}|${razorpay_payment_id}`;
    const expectedSignature = crypto
      .createHmac("sha256", razorpaySecret)
      .update(body)
      .digest("hex");

    if (!timingSafeHexEqual(expectedSignature, razorpay_signature)) {
      paymentRecord.status = "failed";
      paymentRecord.failureReason = "Invalid payment signature";
      await paymentRecord.save();

      return res.status(400).json({
        success: false,
        message: "Invalid payment signature. Payment could not be verified.",
      });
    }

    // Enroll using the courses stored in the DB order record (never trust client course list)
    const courseList = paymentRecord.courses.map((id) => id.toString());
    await enrollStudents(courseList, userId);

    paymentRecord.status = "paid";
    paymentRecord.razorpayPaymentId = razorpay_payment_id;
    paymentRecord.razorpaySignature = razorpay_signature;
    paymentRecord.paidAt = new Date();
    paymentRecord.enrolled = true;
    await paymentRecord.save();

    return res.status(200).json({
      success: true,
      message: "Payment verified and course enrolled successfully",
    });
  } catch (error) {
    console.error("verifyPayment error:", error);
    return res.status(500).json({
      success: false,
      message: "Payment verification failed",
    });
  }
};

/* ================= RAZORPAY WEBHOOK ================= */
exports.razorpayWebhook = async (req, res) => {
  try {
    const webhookSecret = getRazorpayWebhookSecret();
    if (!webhookSecret) {
      console.error("CRITICAL: RAZORPAY_WEBHOOK_SECRET is not set");
      return res.status(500).json({
        success: false,
        message: "Webhook secret is not configured",
      });
    }

    const signature = req.headers["x-razorpay-signature"];
    if (!signature || !req.rawBody) {
      return res.status(400).json({
        success: false,
        message: "Missing webhook signature or raw body",
      });
    }

    const expectedSignature = crypto
      .createHmac("sha256", webhookSecret)
      .update(req.rawBody)
      .digest("hex");

    if (!timingSafeHexEqual(expectedSignature, String(signature))) {
      return res.status(400).json({
        success: false,
        message: "Invalid webhook signature",
      });
    }

    const event = req.body;
    const eventType = event?.event;
    const eventId = req.headers["x-razorpay-event-id"] || `${eventType}:${event?.payload?.payment?.entity?.id || event?.payload?.order?.entity?.id || Date.now()}`;

    const paymentEntity = event?.payload?.payment?.entity;
    const orderEntity = event?.payload?.order?.entity;
    const orderId = paymentEntity?.order_id || orderEntity?.id;

    if (!orderId) {
      return res.status(200).json({ received: true });
    }

    const paymentRecord = await Payment.findOne({ razorpayOrderId: orderId });
    if (!paymentRecord) {
      return res.status(200).json({ received: true });
    }

    // Replay protection
    if (paymentRecord.webhookEvents.includes(eventId)) {
      return res.status(200).json({ received: true, duplicate: true });
    }

    if (eventType === "payment.captured" || eventType === "order.paid") {
      if (!paymentRecord.enrolled) {
        const courseList = paymentRecord.courses.map((id) => id.toString());
        await enrollStudents(courseList, paymentRecord.userId);
        paymentRecord.enrolled = true;
      }
      paymentRecord.status = "paid";
      if (paymentEntity?.id) {
        paymentRecord.razorpayPaymentId = paymentEntity.id;
      }
      paymentRecord.paidAt = paymentRecord.paidAt || new Date();
    } else if (eventType === "payment.failed") {
      if (paymentRecord.status !== "paid") {
        paymentRecord.status = "failed";
        paymentRecord.failureReason =
          paymentEntity?.error_description || "Payment failed";
      }
    } else if (eventType === "refund.created" || eventType === "payment.refunded") {
      paymentRecord.status = "refunded";
    }

    paymentRecord.webhookEvents.push(eventId);
    await paymentRecord.save();

    return res.status(200).json({ received: true });
  } catch (error) {
    console.error("razorpayWebhook error:", error);
    return res.status(500).json({
      success: false,
      message: "Webhook processing failed",
    });
  }
};

/* ================= PAYMENT SUCCESS EMAIL ================= */
exports.sendPaymentSuccessEmail = async (req, res) => {
  try {
    const { orderId, paymentId } = req.body;
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const [user, paymentRecord] = await Promise.all([
      User.findById(userId),
      orderId
        ? Payment.findOne({ razorpayOrderId: orderId, userId })
        : Promise.resolve(null),
    ]);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    if (!paymentRecord || paymentRecord.status !== "paid") {
      return res.status(400).json({
        success: false,
        message: "No verified payment found for this order",
      });
    }

    try {
      await mailSender(
        user.email,
        "Payment Received",
        paymentSuccessEmail(
          `${user.firstName} ${user.lastName}`,
          paymentRecord.amount / 100,
          paymentRecord.razorpayOrderId,
          paymentId || paymentRecord.razorpayPaymentId
        )
      );
    } catch (mailErr) {
      console.warn("sendPaymentSuccessEmail mail delivery failed:", mailErr.message);
      return res.status(200).json({
        success: true,
        emailSent: false,
        message: "Payment recorded; email notification unavailable right now.",
      });
    }

    return res.status(200).json({ success: true, emailSent: true });
  } catch (error) {
    console.error("sendPaymentSuccessEmail error:", error);
    return res.status(500).json({ success: false });
  }
};

/* ================= PURCHASE HISTORY ================= */
exports.getPurchaseHistory = async (req, res) => {
  try {
    const userId = req.user.id;
    const payments = await Payment.find({ userId })
      .populate("courses", "courseName thumbnail price")
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      data: payments,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to fetch purchase history",
    });
  }
};

/* ================= ENROLL STUDENTS (internal, idempotent) ================= */
const enrollStudents = async (courses, userId) => {
  let session = null;
  let useTransaction = true;

  try {
    session = await mongoose.startSession();
    session.startTransaction();
  } catch (err) {
    useTransaction = false;
    session = null;
  }

  try {
    for (const courseId of courses) {
      if (!mongoose.Types.ObjectId.isValid(courseId)) {
        throw new Error(`Invalid course ID: ${courseId}`);
      }

      const updateOpts = useTransaction ? { new: true, session } : { new: true };

      const course = await Course.findByIdAndUpdate(
        courseId,
        { $addToSet: { studentsEnrolled: userId } },
        updateOpts
      );

      if (!course) {
        throw new Error("Course not found during enrollment");
      }

      // Idempotent CourseProgress creation
      let progress = useTransaction
        ? await CourseProgress.findOne({ courseID: courseId, userId }).session(session)
        : await CourseProgress.findOne({ courseID: courseId, userId });

      if (!progress) {
        const progressData = {
          courseID: courseId,
          userId,
          completedVideos: [],
        };
        const created = useTransaction
          ? await CourseProgress.create([progressData], { session })
          : [await CourseProgress.create(progressData)];
        progress = created[0];
      }

      await User.findByIdAndUpdate(
        userId,
        {
          $addToSet: {
            courses: courseId,
            courseProgress: progress._id,
          },
        },
        updateOpts
      );

      const user = useTransaction
        ? await User.findById(userId).session(session)
        : await User.findById(userId);

      if (user) {
        try {
          await mailSender(
            user.email,
            `Successfully Enrolled in ${course.courseName}`,
            courseEnrollmentEmail(
              course.courseName,
              `${user.firstName} ${user.lastName}`
            )
          );
        } catch (mailErr) {
          console.error("Enrollment email error:", mailErr.message);
        }
      }
    }

    if (useTransaction && session) {
      await session.commitTransaction();
      session.endSession();
    }
  } catch (error) {
    if (useTransaction && session) {
      await session.abortTransaction();
      session.endSession();
    }
    throw error;
  }
};
