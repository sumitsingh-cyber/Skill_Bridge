const Course = require("../models/Course");
const Payment = require("../models/Payment");
const CourseProgress = require("../models/CourseProgress");
const AssessmentAttempt = require("../models/AssessmentAttempt");
const { generateModelResponse } = require("../config/ai");

exports.getInstructorAnalytics = async (req, res) => {
  try {
    const instructorId = req.user.id;
    const { courseId } = req.query;

    const courseQuery = { instructor: instructorId };
    if (courseId) courseQuery._id = courseId;

    const courses = await Course.find(courseQuery)
      .populate({
        path: "courseContent",
        populate: { path: "subSection", select: "title" },
      })
      .populate("ratingAndReviews", "rating")
      .sort({ createdAt: -1 })
      .lean();

    const courseIds = courses.map((c) => c._id);

    const [paidPayments, progressDocs, assessmentStats] = await Promise.all([
      Payment.find({ status: "paid", courses: { $in: courseIds } })
        .select("courses amount paidAt createdAt")
        .lean(),
      CourseProgress.find({ courseID: { $in: courseIds } }).lean(),
      AssessmentAttempt.aggregate([
        { $match: { courseId: { $in: courseIds } } },
        {
          $group: {
            _id: "$courseId",
            avgScore: { $avg: "$scorePercentage" },
            attempts: { $sum: 1 },
          },
        },
      ]),
    ]);

    const assessmentMap = new Map(
      assessmentStats.map((a) => [String(a._id), a])
    );

    const verifiedRevenueInr = paidPayments.reduce(
      (sum, p) => sum + (p.amount || 0) / 100,
      0
    );

    const courseBreakdowns = courses.map((course) => {
      const enrolledCount = (course.studentsEnrolled || []).length;
      const allLectures = (course.courseContent || []).flatMap(
        (sec) => sec.subSection || []
      );
      const totalLectures = allLectures.length;

      const courseProgressDocs = progressDocs.filter(
        (p) => String(p.courseID) === String(course._id)
      );

      let avgCompletionRate = 0;
      if (enrolledCount > 0 && totalLectures > 0) {
        const sumPct = courseProgressDocs.reduce(
          (acc, p) =>
            acc + Math.min(100, ((p.completedVideos?.length || 0) / totalLectures) * 100),
          0
        );
        avgCompletionRate = Math.round(sumPct / enrolledCount);
      }

      // Identify lowest completion lesson (drop-off point)
      let lowestLesson = null;
      if (totalLectures > 0 && enrolledCount > 0) {
        let minCompletions = Infinity;
        for (const lec of allLectures) {
          const count = courseProgressDocs.filter((p) =>
            (p.completedVideos || []).some((vid) => String(vid) === String(lec._id))
          ).length;
          if (count < minCompletions) {
            minCompletions = count;
            lowestLesson = {
              title: lec.title,
              completionRate: Math.round((count / enrolledCount) * 100),
            };
          }
        }
      }

      const ratings = course.ratingAndReviews || [];
      const avgRating =
        ratings.length > 0
          ? Math.round((ratings.reduce((s, r) => s + (r.rating || 0), 0) / ratings.length) * 10) / 10
          : 0;

      const assess = assessmentMap.get(String(course._id));

      return {
        courseId: String(course._id),
        courseName: course.courseName,
        status: course.status,
        price: course.price,
        enrolledCount,
        totalLectures,
        avgCompletionRate,
        lowestLesson,
        avgRating,
        reviewCount: ratings.length,
        avgQuizScore: assess ? Math.round(assess.avgScore) : null,
        quizAttempts: assess ? assess.attempts : 0,
      };
    });

    return res.status(200).json({
      success: true,
      data: {
        summary: {
          totalCourses: courses.length,
          publishedCourses: courses.filter((c) => c.status === "Published").length,
          draftCourses: courses.filter((c) => c.status !== "Published").length,
          totalEnrollments: courses.reduce(
            (s, c) => s + (c.studentsEnrolled?.length || 0),
            0
          ),
          verifiedRevenueInr,
        },
        courses: courseBreakdowns,
      },
    });
  } catch (error) {
    console.error("getInstructorAnalytics error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to compute instructor analytics",
    });
  }
};

exports.askAnalyticsQuestion = async (req, res) => {
  try {
    const { question } = req.body;
    if (!question) {
      return res.status(400).json({ success: false, message: "Question is required" });
    }

    // Reuse deterministic analytics computation
    let analyticsPayload = null;
    await exports.getInstructorAnalytics(
      { user: req.user, query: {} },
      {
        status: () => ({
          json: (d) => {
            analyticsPayload = d?.data;
          },
        }),
      }
    );

    const aiRes = await generateModelResponse({
      systemInstruction:
        "Answer the instructor's question strictly using the provided verified database analytics JSON. Do not invent numbers or unsupported causal claims.",
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Analytics JSON:\n${JSON.stringify(analyticsPayload)}\n\nQuestion: ${question}`,
            },
          ],
        },
      ],
    });

    return res.status(200).json({
      success: true,
      answer:
        aiRes?.text ||
        `Verified summary: ${analyticsPayload?.summary?.totalCourses || 0} courses, ${analyticsPayload?.summary?.totalEnrollments || 0} enrollments, ₹${analyticsPayload?.summary?.verifiedRevenueInr || 0} verified revenue.`,
      analytics: analyticsPayload,
    });
  } catch {
    return res.status(500).json({ success: false, message: "Analytics query failed" });
  }
};
