const { z } = require("zod");
const crypto = require("crypto");
const mongoose = require("mongoose");
const Course = require("../models/Course");
const Category = require("../models/category");
const Section = require("../models/Section");
const SubSection = require("../models/SubSection");
const User = require("../models/User");
const Profile = require("../models/Profile");
const Payment = require("../models/Payment");
const CourseProgress = require("../models/CourseProgress");
const AIConfirmation = require("../models/AIConfirmation");
const AuditLog = require("../models/AuditLog");
const SkillProfile = require("../models/SkillProfile");
const LearningRoadmap = require("../models/LearningRoadmap");
const { buildCareerRoadmap } = require("./skillGraph");
const { retrieveCourseChunks } = require("./ragEngine");

const createConfirmation = async ({
  user,
  conversationId,
  action,
  resourceType,
  resourceId,
  params,
  summary,
}) => {
  const confirmationId = crypto.randomBytes(16).toString("hex");
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes
  await AIConfirmation.create({
    confirmationId,
    userId: user.id,
    role: user.accountType,
    conversationId: conversationId || undefined,
    action,
    resourceType,
    resourceId: resourceId ? String(resourceId) : undefined,
    params: params || {},
    summary,
    status: "pending",
    expiresAt,
  });

  return {
    requiresConfirmation: true,
    confirmationId,
    action,
    resourceType,
    resourceId: resourceId ? String(resourceId) : undefined,
    summary,
  };
};

// ================= STUDENT TOOL DEFINITIONS (preserved) =================
const STUDENT_TOOLS = {
  search_courses: {
    description:
      "Search published courses on SkillBridge by keyword, category name, maxPrice, or minRating.",
    parametersSchema: z.object({
      query: z.string().max(120).optional(),
      category: z.string().max(80).optional(),
      maxPrice: z.number().min(0).optional(),
      limit: z.number().int().min(1).max(20).optional(),
    }),
    geminiDeclaration: {
      name: "search_courses",
      description:
        "Search published courses by keyword, category, and optional maximum price in INR.",
      parameters: {
        type: "OBJECT",
        properties: {
          query: { type: "STRING", description: "Search keyword" },
          category: { type: "STRING", description: "Category name" },
          maxPrice: { type: "NUMBER", description: "Maximum price in INR" },
          limit: { type: "NUMBER", description: "Max results (1-20)" },
        },
      },
    },
    execute: async (args) => {
      const filter = {
        status: "Published",
        courseContent: { $exists: true, $not: { $size: 0 } },
      };

      if (args.query) {
        const escaped = args.query.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const rx = new RegExp(escaped, "i");
        filter.$or = [{ courseName: rx }, { courseDescription: rx }, { tag: rx }];
      }

      if (typeof args.maxPrice === "number") {
        filter.price = { $lte: args.maxPrice };
      }

      if (args.category) {
        const catEscaped = args.category.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const cat = await Category.findOne({ name: new RegExp(catEscaped, "i") }).lean();
        if (cat) filter.category = cat._id;
      }

      const courses = await Course.find(filter)
        .select("courseName courseDescription price thumbnail category instructor studentsEnrolled ratingAndReviews")
        .populate("category", "name")
        .populate("instructor", "firstName lastName")
        .populate("ratingAndReviews", "rating")
        .limit(args.limit || 8)
        .lean();

      return {
        count: courses.length,
        courses: courses.map((c) => {
          const ratings = c.ratingAndReviews || [];
          const avgRating =
            ratings.length > 0
              ? Math.round((ratings.reduce((s, r) => s + (r.rating || 0), 0) / ratings.length) * 10) / 10
              : 0;
          return {
            courseId: String(c._id),
            courseName: c.courseName,
            price: c.price,
            thumbnail: c.thumbnail,
            category: c.category?.name || "General",
            instructor: c.instructor ? `${c.instructor.firstName} ${c.instructor.lastName}` : "Instructor",
            studentsCount: (c.studentsEnrolled || []).length,
            avgRating,
          };
        }),
      };
    },
  },

  compare_courses: {
    description: "Compare 2 to 4 published courses side-by-side by course IDs.",
    parametersSchema: z.object({
      courseIds: z.array(z.string()).min(2).max(4),
    }),
    geminiDeclaration: {
      name: "compare_courses",
      description: "Compare 2 to 4 courses by their MongoDB courseIds.",
      parameters: {
        type: "OBJECT",
        properties: {
          courseIds: {
            type: "ARRAY",
            items: { type: "STRING" },
            description: "Array of 2-4 course IDs",
          },
        },
        required: ["courseIds"],
      },
    },
    execute: async (args) => {
      const validIds = args.courseIds.filter((id) => mongoose.Types.ObjectId.isValid(id));
      const courses = await Course.find({ _id: { $in: validIds }, status: "Published" })
        .populate("category", "name")
        .populate("instructor", "firstName lastName")
        .populate("courseContent", "sectionName subSection")
        .populate("ratingAndReviews", "rating")
        .lean();

      return {
        comparison: courses.map((c) => {
          const totalLectures = (c.courseContent || []).reduce(
            (s, sec) => s + (sec.subSection?.length || 0),
            0
          );
          const ratings = c.ratingAndReviews || [];
          const avgRating =
            ratings.length > 0
              ? Math.round((ratings.reduce((s, r) => s + (r.rating || 0), 0) / ratings.length) * 10) / 10
              : 0;
          return {
            courseId: String(c._id),
            courseName: c.courseName,
            price: c.price,
            category: c.category?.name || "General",
            instructor: c.instructor ? `${c.instructor.firstName} ${c.instructor.lastName}` : "Instructor",
            sections: (c.courseContent || []).length,
            lectures: totalLectures,
            studentsCount: (c.studentsEnrolled || []).length,
            avgRating,
          };
        }),
      };
    },
  },

  get_my_enrolled_courses: {
    description: "Get the authenticated student's enrolled courses and completion progress.",
    parametersSchema: z.object({}),
    geminiDeclaration: {
      name: "get_my_enrolled_courses",
      description: "Fetch the student's enrolled courses and progress percentages.",
      parameters: { type: "OBJECT", properties: {} },
    },
    execute: async (_args, user) => {
      const courses = await Course.find({ studentsEnrolled: user.id })
        .select("courseName thumbnail price courseContent")
        .populate({ path: "courseContent", select: "sectionName subSection" })
        .lean();

      const progressDocs = await CourseProgress.find({ userId: user.id }).lean();
      const progressMap = new Map(
        progressDocs.map((p) => [String(p.courseID), p.completedVideos || []])
      );

      return {
        count: courses.length,
        enrolledCourses: courses.map((c) => {
          const totalLectures = (c.courseContent || []).reduce(
            (s, sec) => s + (sec.subSection?.length || 0),
            0
          );
          const completed = progressMap.get(String(c._id)) || [];
          const progressPercentage =
            totalLectures === 0
              ? 0
              : Math.min(100, Math.round((completed.length / totalLectures) * 100));
          const firstSectionId = c.courseContent?.[0]?._id ? String(c.courseContent[0]._id) : null;
          const firstSubId = c.courseContent?.[0]?.subSection?.[0]
            ? String(c.courseContent[0].subSection[0])
            : null;
          return {
            courseId: String(c._id),
            courseName: c.courseName,
            progressPercentage,
            completedLectures: completed.length,
            totalLectures,
            resumeUrl:
              firstSectionId && firstSubId
                ? `/view-course/${c._id}/section/${firstSectionId}/sub-section/${firstSubId}`
                : `/view-course/${c._id}`,
          };
        }),
      };
    },
  },

  get_my_purchase_history: {
    description: "Get the authenticated student's verified purchase and payment history.",
    parametersSchema: z.object({}),
    geminiDeclaration: {
      name: "get_my_purchase_history",
      description: "Fetch the student's Razorpay payment and course purchase history.",
      parameters: { type: "OBJECT", properties: {} },
    },
    execute: async (_args, user) => {
      const payments = await Payment.find({ userId: user.id })
        .populate("courses", "courseName price")
        .sort({ createdAt: -1 })
        .limit(15)
        .lean();

      return {
        count: payments.length,
        payments: payments.map((p) => ({
          orderId: p.razorpayOrderId,
          paymentId: p.razorpayPaymentId || null,
          amountInr: (p.amount || 0) / 100,
          status: p.status,
          courses: (p.courses || []).map((c) => c.courseName),
          date: p.paidAt || p.createdAt,
        })),
      };
    },
  },

  manage_wishlist: {
    description: "Add or remove a course from the student's wishlist, or list wishlist items.",
    parametersSchema: z.object({
      action: z.enum(["list", "add", "remove"]),
      courseId: z.string().optional(),
    }),
    geminiDeclaration: {
      name: "manage_wishlist",
      description: "List, add, or remove a course from the student's wishlist.",
      parameters: {
        type: "OBJECT",
        properties: {
          action: { type: "STRING", description: "list, add, or remove" },
          courseId: { type: "STRING", description: "Course ID for add/remove" },
        },
        required: ["action"],
      },
    },
    execute: async (args, user) => {
      if (args.action === "list") {
        const u = await User.findById(user.id)
          .select("wishlist")
          .populate("wishlist", "courseName price thumbnail")
          .lean();
        return { wishlist: u?.wishlist || [] };
      }

      if (!args.courseId || !mongoose.Types.ObjectId.isValid(args.courseId)) {
        throw new Error("Valid courseId is required");
      }

      const op =
        args.action === "add"
          ? { $addToSet: { wishlist: args.courseId } }
          : { $pull: { wishlist: args.courseId } };
      const updated = await User.findByIdAndUpdate(user.id, op, { new: true })
        .select("wishlist")
        .populate("wishlist", "courseName price")
        .lean();
      return {
        action: args.action,
        wishlist: updated?.wishlist || [],
        syncEvents: ["wishlist"],
      };
    },
  },

  generate_career_roadmap: {
    description:
      "Analyze skill gaps and generate a personalized, budget-aware, time-aware career roadmap using real published courses.",
    parametersSchema: z.object({
      targetCareer: z.string().min(2).max(80),
      knownSkills: z.array(z.string()).max(25).optional(),
      budgetInr: z.number().min(0).optional(),
      dailyHours: z.number().min(0.5).max(16).optional(),
      targetDays: z.number().int().min(7).max(365).optional(),
    }),
    geminiDeclaration: {
      name: "generate_career_roadmap",
      description:
        "Generate a personalized skill-gap analysis and budget-aware learning roadmap.",
      parameters: {
        type: "OBJECT",
        properties: {
          targetCareer: { type: "STRING", description: "e.g., MERN Stack Developer" },
          knownSkills: {
            type: "ARRAY",
            items: { type: "STRING" },
            description: "Skills the student already knows",
          },
          budgetInr: { type: "NUMBER", description: "Budget in INR" },
          dailyHours: { type: "NUMBER", description: "Study hours per day" },
          targetDays: { type: "NUMBER", description: "Target timeline in days" },
        },
        required: ["targetCareer"],
      },
    },
    execute: async (args, user) => {
      const roadmap = await buildCareerRoadmap({
        targetCareer: args.targetCareer,
        knownSkills: args.knownSkills || [],
        budgetInr: args.budgetInr ?? 1000,
        dailyHours: args.dailyHours ?? 2,
        targetDays: args.targetDays ?? 60,
      });

      await SkillProfile.findOneAndUpdate(
        { userId: user.id },
        {
          userId: user.id,
          targetCareer: roadmap.targetCareer,
          knownSkills: roadmap.knownSkills,
          dailyStudyHours: roadmap.dailyHours,
          budgetInr: roadmap.budgetInr,
          lastActiveDate: new Date(),
        },
        { upsert: true, new: true }
      );

      await LearningRoadmap.create({
        userId: user.id,
        targetCareer: roadmap.targetCareer,
        targetDays: roadmap.targetDays,
        dailyHours: roadmap.dailyHours,
        budgetInr: roadmap.budgetInr,
        knownSkills: roadmap.knownSkills,
        missingSkills: roadmap.missingSkills,
        totalEstimatedHours: roadmap.totalEstimatedHours,
        totalSelectedCost: roadmap.totalSelectedCost,
        milestones: roadmap.milestones,
        weeklyPlan: roadmap.weeklyPlan,
      });

      return { ...roadmap, syncEvents: ["roadmap"] };
    },
  },

  ask_course_rag: {
    description:
      "Answer a question grounded strictly in an enrolled course's content and materials with source citations.",
    parametersSchema: z.object({
      courseId: z.string(),
      question: z.string().min(3).max(500),
    }),
    geminiDeclaration: {
      name: "ask_course_rag",
      description:
        "Retrieve authorized course content chunks to answer a student's question with citations.",
      parameters: {
        type: "OBJECT",
        properties: {
          courseId: { type: "STRING", description: "Course ID" },
          question: { type: "STRING", description: "Student question" },
        },
        required: ["courseId", "question"],
      },
    },
    execute: async (args, user) => {
      if (!mongoose.Types.ObjectId.isValid(args.courseId)) {
        throw new Error("Invalid courseId");
      }
      const ragResult = await retrieveCourseChunks({
        courseId: args.courseId,
        user,
        query: args.question,
      });

      if (!ragResult.authorized) {
        return { authorized: false, error: ragResult.error, citations: [] };
      }

      if (ragResult.chunks.length === 0) {
        return {
          authorized: true,
          grounded: false,
          message:
            "No matching content was found in this course's materials to answer that question.",
          citations: [],
        };
      }

      return {
        authorized: true,
        grounded: true,
        latencyMs: ragResult.latencyMs,
        excerpts: ragResult.chunks.map((c) => ({
          source: c.documentTitle,
          sourceType: c.sourceType,
          score: c.score,
          text: c.text,
        })),
      };
    },
  },

  initiate_course_purchase: {
    description:
      "Request student confirmation before opening secure Razorpay checkout for one or more published courses.",
    parametersSchema: z.object({
      courseIds: z.array(z.string()).min(1).max(10),
    }),
    geminiDeclaration: {
      name: "initiate_course_purchase",
      description:
        "Prepare a course purchase for explicit student confirmation before launching Razorpay checkout.",
      parameters: {
        type: "OBJECT",
        properties: {
          courseIds: {
            type: "ARRAY",
            items: { type: "STRING" },
            description: "Published course IDs to purchase",
          },
        },
        required: ["courseIds"],
      },
    },
    execute: async (args, user, { conversationId }) => {
      const validIds = args.courseIds.filter((id) => mongoose.Types.ObjectId.isValid(id));
      if (!validIds.length) throw new Error("No valid course IDs provided");

      const courses = await Course.find({
        _id: { $in: validIds },
        status: "Published",
      })
        .select("courseName price studentsEnrolled")
        .lean();

      if (!courses.length) throw new Error("No eligible published courses found");

      const eligible = courses.filter(
        (c) => !(c.studentsEnrolled || []).some((id) => String(id) === String(user.id))
      );
      if (!eligible.length) {
        return { message: "You are already enrolled in the selected course(s)." };
      }

      const totalAmount = eligible.reduce((sum, c) => sum + (Number(c.price) || 0), 0);
      const names = eligible.map((c) => `${c.courseName} (₹${c.price})`).join(", ");

      return createConfirmation({
        user,
        conversationId,
        action: "initiate_course_purchase",
        resourceType: "Course",
        resourceId: eligible.map((c) => String(c._id)).join(","),
        params: { courseIds: eligible.map((c) => String(c._id)), totalAmount },
        summary: `Confirm checkout for ${eligible.length} course(s): ${names}. Total: ₹${totalAmount}.`,
      });
    },
  },
};

// ================= INSTRUCTOR TOOL DEFINITIONS (Full Autonomous Operator) =================
const ALLOWED_INSTRUCTOR_DESTINATIONS = {
  profile: "/dashboard/my-profile",
  dashboard: "/dashboard/instructor",
  analytics: "/dashboard/instructor",
  my_courses: "/dashboard/my-courses",
  add_course: "/dashboard/add-course",
  settings: "/dashboard/settings",
  password: "/dashboard/settings",
  profile_picture: "/dashboard/settings",
};

const verifyInstructorCourse = async (courseId, userId) => {
  if (!courseId || !mongoose.Types.ObjectId.isValid(courseId)) {
    throw new Error("Valid courseId is required");
  }
  const course = await Course.findById(courseId);
  if (!course) throw new Error("Course not found");
  if (String(course.instructor) !== String(userId)) {
    throw new Error("Forbidden: You can only access or modify courses you own.");
  }
  return course;
};

const INSTRUCTOR_TOOLS = {
  // 1. Navigation (Immediate, Safe, Allowlisted)
  navigate_dashboard: {
    description:
      "Navigate the instructor dashboard to an allowlisted page: profile, dashboard, analytics, my_courses, add_course, settings, password, profile_picture, edit_course, course_builder, course_preview, or back.",
    parametersSchema: z.object({
      destination: z.enum([
        "profile",
        "dashboard",
        "analytics",
        "my_courses",
        "add_course",
        "settings",
        "password",
        "profile_picture",
        "edit_course",
        "course_builder",
        "course_preview",
        "back",
      ]),
      courseId: z.string().optional(),
    }),
    geminiDeclaration: {
      name: "navigate_dashboard",
      description:
        "Navigate the instructor to a dashboard page (profile, dashboard, analytics, my_courses, add_course, settings, password, profile_picture, edit_course, course_builder, course_preview, back).",
      parameters: {
        type: "OBJECT",
        properties: {
          destination: { type: "STRING" },
          courseId: { type: "STRING", description: "Required for edit_course, course_builder, course_preview" },
        },
        required: ["destination"],
      },
    },
    execute: async (args, user) => {
      if (args.destination === "back") {
        return {
          navigated: true,
          destination: "back",
          frontendAction: { type: "NAVIGATE_BACK" },
        };
      }

      if (["edit_course", "course_builder", "course_preview"].includes(args.destination)) {
        const course = await verifyInstructorCourse(args.courseId, user.id);
        const path =
          args.destination === "course_preview"
            ? `/courses/${course._id}`
            : `/dashboard/edit-course/${course._id}`;
        return {
          navigated: true,
          path,
          courseId: String(course._id),
          courseName: course.courseName,
          frontendAction: {
            type: "NAVIGATE",
            path,
            step: args.destination === "course_builder" ? 2 : undefined,
          },
        };
      }

      const path = ALLOWED_INSTRUCTOR_DESTINATIONS[args.destination];
      return {
        navigated: true,
        path,
        frontendAction: { type: "NAVIGATE", path },
      };
    },
  },

  // 2. Profile Management & Profile Picture
  get_my_profile: {
    description: "Retrieve the authenticated instructor's current profile and settings.",
    parametersSchema: z.object({}),
    geminiDeclaration: {
      name: "get_my_profile",
      description: "Fetch the authenticated instructor's profile details.",
      parameters: { type: "OBJECT", properties: {} },
    },
    execute: async (_args, user) => {
      const u = await User.findById(user.id)
        .select("-password -token -resetPasswordExpires")
        .populate("additionalDetails")
        .lean();
      if (!u) throw new Error("User not found");
      return {
        firstName: u.firstName,
        lastName: u.lastName,
        email: u.email,
        accountType: u.accountType,
        image: u.Image,
        about: u.additionalDetails?.about || "",
        gender: u.additionalDetails?.gender || "",
        dateOfBirth: u.additionalDetails?.dateOfBirth || "",
        contactNumber: u.additionalDetails?.contactNumber || "",
      };
    },
  },

  update_my_profile: {
    description:
      "Update the authenticated instructor's profile fields (firstName, lastName, about, gender, dateOfBirth, contactNumber) in MongoDB and sync Redux.",
    parametersSchema: z.object({
      firstName: z.string().min(1).max(60).optional(),
      lastName: z.string().min(1).max(60).optional(),
      about: z.string().max(1000).optional(),
      gender: z.string().max(40).optional(),
      dateOfBirth: z.string().max(30).optional(),
      contactNumber: z.union([z.string(), z.number()]).optional(),
    }),
    geminiDeclaration: {
      name: "update_my_profile",
      description: "Update instructor profile fields and synchronize the dashboard.",
      parameters: {
        type: "OBJECT",
        properties: {
          firstName: { type: "STRING" },
          lastName: { type: "STRING" },
          about: { type: "STRING", description: "Instructor biography" },
          gender: { type: "STRING" },
          dateOfBirth: { type: "STRING" },
          contactNumber: { type: "STRING" },
        },
      },
    },
    execute: async (args, user) => {
      const u = await User.findById(user.id);
      if (!u) throw new Error("User not found");

      if (args.firstName) u.firstName = args.firstName.trim();
      if (args.lastName) u.lastName = args.lastName.trim();
      await u.save();

      let profile = u.additionalDetails ? await Profile.findById(u.additionalDetails) : null;
      if (!profile) {
        profile = await Profile.create({});
        u.additionalDetails = profile._id;
        await u.save();
      }
      if (args.about !== undefined) profile.about = args.about;
      if (args.gender !== undefined) profile.gender = args.gender;
      if (args.dateOfBirth !== undefined) profile.dateOfBirth = args.dateOfBirth;
      if (args.contactNumber !== undefined) {
        const num = Number(args.contactNumber);
        if (!Number.isNaN(num)) profile.contactNumber = num;
      }
      await profile.save();

      const updatedUser = await User.findById(user.id)
        .select("-password -token -resetPasswordExpires")
        .populate("additionalDetails")
        .lean();

      return {
        updated: true,
        profile: {
          firstName: updatedUser.firstName,
          lastName: updatedUser.lastName,
          about: updatedUser.additionalDetails?.about || "",
          contactNumber: updatedUser.additionalDetails?.contactNumber || "",
          gender: updatedUser.additionalDetails?.gender || "",
          dateOfBirth: updatedUser.additionalDetails?.dateOfBirth || "",
        },
        syncEvents: ["profile"],
        frontendAction: {
          type: "UPDATE_REDUX_USER",
          user: { ...updatedUser, image: updatedUser.Image },
        },
      };
    },
  },

  request_profile_picture_upload: {
    description:
      "Open the profile picture settings and prompt the instructor to choose an image file for Cloudinary upload.",
    parametersSchema: z.object({}),
    geminiDeclaration: {
      name: "request_profile_picture_upload",
      description: "Prompt the instructor to select a profile image file and open Settings.",
      parameters: { type: "OBJECT", properties: {} },
    },
    execute: async () => {
      return {
        requiresUserInput: true,
        inputType: "file_upload",
        target: "profile_picture",
        accept: "image/png,image/jpeg,image/webp",
        message: "Please choose an image file (PNG, JPEG, or WebP, max 5 MB) to update your profile picture.",
        frontendAction: { type: "NAVIGATE", path: "/dashboard/settings" },
      };
    },
  },

  // 3. Analytics & Earnings
  get_my_courses_and_analytics: {
    description:
      "Get the instructor's own courses, enrollment counts, best-performing course, and verified Razorpay revenue.",
    parametersSchema: z.object({}),
    geminiDeclaration: {
      name: "get_my_courses_and_analytics",
      description:
        "Fetch the instructor's courses, student enrollments, and verified revenue.",
      parameters: { type: "OBJECT", properties: {} },
    },
    execute: async (_args, user) => {
      const courses = await Course.find({ instructor: user.id })
        .populate("category", "name")
        .populate("courseContent", "sectionName subSection")
        .sort({ createdAt: -1 })
        .lean();

      const courseIds = courses.map((c) => c._id);
      const paidOrders = await Payment.find({
        status: "paid",
        courses: { $in: courseIds },
      })
        .select("courses amount")
        .lean();

      const verifiedRevenueInr = paidOrders.reduce(
        (sum, order) => sum + (order.amount || 0) / 100,
        0
      );

      const totalStudents = courses.reduce(
        (acc, c) => acc + (c.studentsEnrolled?.length || 0),
        0
      );

      const sortedByStudents = [...courses].sort(
        (a, b) => (b.studentsEnrolled?.length || 0) - (a.studentsEnrolled?.length || 0)
      );

      return {
        totalCourses: courses.length,
        publishedCourses: courses.filter((c) => c.status === "Published").length,
        draftCourses: courses.filter((c) => c.status !== "Published").length,
        totalStudents,
        verifiedRevenueInr,
        bestPerformingCourse: sortedByStudents[0]
          ? {
              courseId: String(sortedByStudents[0]._id),
              courseName: sortedByStudents[0].courseName,
              studentsEnrolled: sortedByStudents[0].studentsEnrolled?.length || 0,
            }
          : null,
        courses: courses.map((c) => ({
          courseId: String(c._id),
          courseName: c.courseName,
          status: c.status,
          price: c.price,
          category: c.category?.name || "General",
          sections: (c.courseContent || []).length,
          studentsEnrolled: (c.studentsEnrolled || []).length,
        })),
      };
    },
  },

  compare_owned_courses: {
    description: "Compare two or more courses owned by this instructor.",
    parametersSchema: z.object({
      courseIds: z.array(z.string()).min(2).max(5),
    }),
    geminiDeclaration: {
      name: "compare_owned_courses",
      description: "Compare 2 to 5 owned courses by courseIds.",
      parameters: {
        type: "OBJECT",
        properties: {
          courseIds: { type: "ARRAY", items: { type: "STRING" } },
        },
        required: ["courseIds"],
      },
    },
    execute: async (args, user) => {
      const validIds = args.courseIds.filter((id) => mongoose.Types.ObjectId.isValid(id));
      const courses = await Course.find({ _id: { $in: validIds }, instructor: user.id })
        .populate("courseContent", "sectionName subSection")
        .populate("ratingAndReviews", "rating")
        .lean();

      return {
        comparison: courses.map((c) => ({
          courseId: String(c._id),
          courseName: c.courseName,
          status: c.status,
          price: c.price,
          studentsEnrolled: (c.studentsEnrolled || []).length,
          sections: (c.courseContent || []).length,
          lectures: (c.courseContent || []).reduce(
            (s, sec) => s + (sec.subSection?.length || 0),
            0
          ),
        })),
      };
    },
  },

  // 4. Course & Curriculum Management
  list_categories: {
    description: "List all available course categories on SkillBridge.",
    parametersSchema: z.object({}),
    geminiDeclaration: {
      name: "list_categories",
      description: "List all available course categories and their IDs.",
      parameters: { type: "OBJECT", properties: {} },
    },
    execute: async () => {
      const cats = await Category.find({}).select("name description").lean();
      return {
        categories: cats.map((c) => ({
          categoryId: String(c._id),
          name: c.name,
          description: c.description,
        })),
      };
    },
  },

  search_owned_courses: {
    description: "Search courses owned by this instructor by keyword or status (Published/Draft).",
    parametersSchema: z.object({
      query: z.string().max(120).optional(),
      status: z.enum(["Published", "Draft"]).optional(),
    }),
    geminiDeclaration: {
      name: "search_owned_courses",
      description: "Search the instructor's own courses by title keyword or status.",
      parameters: {
        type: "OBJECT",
        properties: {
          query: { type: "STRING" },
          status: { type: "STRING", description: "Published or Draft" },
        },
      },
    },
    execute: async (args, user) => {
      const filter = { instructor: user.id };
      if (args.status) filter.status = args.status;
      if (args.query) {
        const esc = args.query.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        filter.courseName = new RegExp(esc, "i");
      }
      const courses = await Course.find(filter)
        .select("courseName price status thumbnail category studentsEnrolled")
        .populate("category", "name")
        .sort({ createdAt: -1 })
        .lean();

      return {
        count: courses.length,
        courses: courses.map((c) => ({
          courseId: String(c._id),
          courseName: c.courseName,
          price: c.price,
          status: c.status,
          category: c.category?.name || "General",
          studentsEnrolled: (c.studentsEnrolled || []).length,
        })),
      };
    },
  },

  create_course_draft: {
    description:
      "Create a new Draft course in MongoDB with optional structured sections for the authenticated instructor.",
    parametersSchema: z.object({
      courseName: z.string().min(3).max(150),
      courseDescription: z.string().min(10).max(2000),
      whatYouWillLearn: z.string().min(5).max(1500).optional(),
      price: z.number().min(0),
      categoryName: z.string().min(2).max(80).optional(),
      tags: z.array(z.string()).max(15).optional(),
      instructions: z.array(z.string()).max(15).optional(),
      sections: z.array(z.string().min(2).max(120)).max(20).optional(),
    }),
    geminiDeclaration: {
      name: "create_course_draft",
      description:
        "Create a Draft course with title, description, price, category, and optional section titles.",
      parameters: {
        type: "OBJECT",
        properties: {
          courseName: { type: "STRING" },
          courseDescription: { type: "STRING" },
          whatYouWillLearn: { type: "STRING" },
          price: { type: "NUMBER" },
          categoryName: { type: "STRING" },
          tags: { type: "ARRAY", items: { type: "STRING" } },
          instructions: { type: "ARRAY", items: { type: "STRING" } },
          sections: { type: "ARRAY", items: { type: "STRING" } },
        },
        required: ["courseName", "courseDescription", "price"],
      },
    },
    execute: async (args, user) => {
      let categoryDoc = null;
      if (args.categoryName) {
        const esc = args.categoryName.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        categoryDoc = await Category.findOne({ name: new RegExp(esc, "i") });
      }
      if (!categoryDoc) categoryDoc = await Category.findOne({});
      if (!categoryDoc) {
        throw new Error("No categories exist yet. Ask Admin to create a category first.");
      }

      const sectionIds = [];
      for (const secTitle of args.sections || []) {
        const sec = await Section.create({ sectionName: secTitle.trim(), subSection: [] });
        sectionIds.push(sec._id);
      }

      const course = await Course.create({
        courseName: args.courseName.trim(),
        courseDescription: args.courseDescription.trim(),
        whatYouWillLearn: (args.whatYouWillLearn || args.courseDescription).trim(),
        price: Number(args.price),
        instructor: user.id,
        category: categoryDoc._id,
        tag: args.tags || [categoryDoc.name],
        instructions: args.instructions || [],
        courseContent: sectionIds,
        status: "Draft",
        thumbnail: "https://via.placeholder.com/640x360?text=SkillBridge+Course",
      });

      await User.findByIdAndUpdate(user.id, { $push: { courses: course._id } });
      await Category.findByIdAndUpdate(categoryDoc._id, { $push: { courses: course._id } });

      return {
        courseId: String(course._id),
        courseName: course.courseName,
        status: course.status,
        price: course.price,
        sectionIds: sectionIds.map((id) => String(id)),
        sectionsCreated: sectionIds.length,
        missingRequirements: [
          "Upload a custom course thumbnail in Edit Course",
          "Upload lecture videos before publishing",
        ],
        editUrl: `/dashboard/edit-course/${course._id}`,
        syncEvents: ["instructorCourses"],
        frontendAction: { type: "NAVIGATE", path: `/dashboard/edit-course/${course._id}` },
      };
    },
  },

  update_course_information: {
    description: "Update metadata (title, description, price, whatYouWillLearn, tags, instructions) on an owned course.",
    parametersSchema: z.object({
      courseId: z.string(),
      courseName: z.string().min(3).max(150).optional(),
      courseDescription: z.string().min(10).max(2000).optional(),
      whatYouWillLearn: z.string().min(5).max(1500).optional(),
      price: z.number().min(0).optional(),
      tags: z.array(z.string()).optional(),
      instructions: z.array(z.string()).optional(),
    }),
    geminiDeclaration: {
      name: "update_course_information",
      description: "Edit metadata fields on an instructor-owned course.",
      parameters: {
        type: "OBJECT",
        properties: {
          courseId: { type: "STRING" },
          courseName: { type: "STRING" },
          courseDescription: { type: "STRING" },
          whatYouWillLearn: { type: "STRING" },
          price: { type: "NUMBER" },
          tags: { type: "ARRAY", items: { type: "STRING" } },
          instructions: { type: "ARRAY", items: { type: "STRING" } },
        },
        required: ["courseId"],
      },
    },
    execute: async (args, user) => {
      const course = await verifyInstructorCourse(args.courseId, user.id);
      if (args.courseName !== undefined) course.courseName = args.courseName.trim();
      if (args.courseDescription !== undefined) course.courseDescription = args.courseDescription;
      if (args.whatYouWillLearn !== undefined) course.whatYouWillLearn = args.whatYouWillLearn;
      if (args.price !== undefined) course.price = Number(args.price);
      if (args.tags !== undefined) course.tag = args.tags;
      if (args.instructions !== undefined) course.instructions = args.instructions;
      await course.save();

      return {
        updated: true,
        courseId: String(course._id),
        courseName: course.courseName,
        price: course.price,
        syncEvents: ["instructorCourses"],
      };
    },
  },

  create_course_section: {
    description: "Add a new curriculum section to an instructor-owned course.",
    parametersSchema: z.object({
      courseId: z.string(),
      sectionName: z.string().min(2).max(120),
    }),
    geminiDeclaration: {
      name: "create_course_section",
      description: "Create a section in an owned course.",
      parameters: {
        type: "OBJECT",
        properties: {
          courseId: { type: "STRING" },
          sectionName: { type: "STRING" },
        },
        required: ["courseId", "sectionName"],
      },
    },
    execute: async (args, user) => {
      const course = await verifyInstructorCourse(args.courseId, user.id);
      const sec = await Section.create({ sectionName: args.sectionName.trim(), subSection: [] });
      course.courseContent.push(sec._id);
      await course.save();

      return {
        courseId: String(course._id),
        sectionId: String(sec._id),
        sectionName: sec.sectionName,
        syncEvents: ["instructorCourses"],
      };
    },
  },

  update_course_section: {
    description: "Rename an existing section in an instructor-owned course.",
    parametersSchema: z.object({
      courseId: z.string(),
      sectionId: z.string(),
      sectionName: z.string().min(2).max(120),
    }),
    geminiDeclaration: {
      name: "update_course_section",
      description: "Rename a section in an owned course.",
      parameters: {
        type: "OBJECT",
        properties: {
          courseId: { type: "STRING" },
          sectionId: { type: "STRING" },
          sectionName: { type: "STRING" },
        },
        required: ["courseId", "sectionId", "sectionName"],
      },
    },
    execute: async (args, user) => {
      const course = await verifyInstructorCourse(args.courseId, user.id);
      if (!course.courseContent.some((id) => String(id) === String(args.sectionId))) {
        throw new Error("Section does not belong to this course");
      }
      const sec = await Section.findByIdAndUpdate(
        args.sectionId,
        { sectionName: args.sectionName.trim() },
        { new: true }
      );
      if (!sec) throw new Error("Section not found");
      return {
        courseId: String(course._id),
        sectionId: String(sec._id),
        sectionName: sec.sectionName,
        syncEvents: ["instructorCourses"],
      };
    },
  },

  create_course_lesson: {
    description:
      "Create a text lesson, quiz, or assignment inside an owned course section.",
    parametersSchema: z.object({
      courseId: z.string(),
      sectionId: z.string(),
      title: z.string().min(2).max(150),
      description: z.string().min(3).max(1500),
      lessonType: z.enum(["text", "quiz", "assignment"]).optional(),
      textContent: z.string().max(8000).optional(),
      assignmentPrompt: z.string().max(3000).optional(),
      quizQuestions: z
        .array(
          z.object({
            question: z.string(),
            options: z.array(z.string()).min(2).max(6),
            correctIndex: z.number().int().min(0).max(5),
            explanation: z.string().optional(),
          })
        )
        .max(15)
        .optional(),
      timeDuration: z.string().optional(),
    }),
    geminiDeclaration: {
      name: "create_course_lesson",
      description: "Create a text lesson, quiz, or assignment in an owned course section.",
      parameters: {
        type: "OBJECT",
        properties: {
          courseId: { type: "STRING" },
          sectionId: { type: "STRING" },
          title: { type: "STRING" },
          description: { type: "STRING" },
          lessonType: { type: "STRING", description: "text, quiz, or assignment" },
          textContent: { type: "STRING" },
          assignmentPrompt: { type: "STRING" },
        },
        required: ["courseId", "sectionId", "title", "description"],
      },
    },
    execute: async (args, user) => {
      const course = await verifyInstructorCourse(args.courseId, user.id);
      if (!course.courseContent.some((id) => String(id) === String(args.sectionId))) {
        throw new Error("Section does not belong to this course");
      }

      const sub = await SubSection.create({
        title: args.title.trim(),
        description: args.description.trim(),
        lessonType: args.lessonType || "text",
        textContent: args.textContent || "",
        assignmentPrompt: args.assignmentPrompt || "",
        quizQuestions: args.quizQuestions || [],
        timeDuration: args.timeDuration || "5",
        videoUrl: "",
      });

      await Section.findByIdAndUpdate(args.sectionId, {
        $push: { subSection: sub._id },
      });

      return {
        courseId: String(course._id),
        sectionId: String(args.sectionId),
        subSectionId: String(sub._id),
        title: sub.title,
        lessonType: sub.lessonType,
        syncEvents: ["instructorCourses"],
      };
    },
  },

  request_resource_upload: {
    description:
      "Pause and prompt the instructor to upload a real course thumbnail or lecture video via Cloudinary.",
    parametersSchema: z.object({
      target: z.enum(["course_thumbnail", "lecture_video"]),
      courseId: z.string(),
      sectionId: z.string().optional(),
    }),
    geminiDeclaration: {
      name: "request_resource_upload",
      description: "Prompt instructor to select a thumbnail image or lecture video file.",
      parameters: {
        type: "OBJECT",
        properties: {
          target: { type: "STRING", description: "course_thumbnail or lecture_video" },
          courseId: { type: "STRING" },
          sectionId: { type: "STRING" },
        },
        required: ["target", "courseId"],
      },
    },
    execute: async (args, user) => {
      const course = await verifyInstructorCourse(args.courseId, user.id);
      return {
        requiresUserInput: true,
        inputType: "file_upload",
        target: args.target,
        courseId: String(course._id),
        sectionId: args.sectionId || null,
        accept:
          args.target === "course_thumbnail"
            ? "image/png,image/jpeg,image/webp"
            : "video/mp4,video/webm,video/quicktime",
        message:
          args.target === "course_thumbnail"
            ? `Please select a thumbnail image for "${course.courseName}" (max 5 MB).`
            : `Please select a lecture video for "${course.courseName}" (max 100 MB).`,
        frontendAction: { type: "NAVIGATE", path: `/dashboard/edit-course/${course._id}` },
      };
    },
  },

  publish_or_unpublish_course: {
    description:
      "Request instructor confirmation to Publish or Unpublish an instructor-owned course.",
    parametersSchema: z.object({
      courseId: z.string(),
      targetStatus: z.enum(["Published", "Draft"]),
    }),
    geminiDeclaration: {
      name: "publish_or_unpublish_course",
      description: "Request confirmation to publish or unpublish an owned course.",
      parameters: {
        type: "OBJECT",
        properties: {
          courseId: { type: "STRING" },
          targetStatus: { type: "STRING", description: "Published or Draft" },
        },
        required: ["courseId", "targetStatus"],
      },
    },
    execute: async (args, user, { conversationId }) => {
      if (!mongoose.Types.ObjectId.isValid(args.courseId)) {
        throw new Error("Invalid courseId");
      }
      const course = await Course.findById(args.courseId).populate({
        path: "courseContent",
        populate: { path: "subSection" },
      });
      if (!course) throw new Error("Course not found");
      if (String(course.instructor) !== String(user.id)) {
        throw new Error("Forbidden: You can only modify courses you own.");
      }

      if (args.targetStatus === "Published") {
        const hasLectures = (course.courseContent || []).some(
          (sec) => (sec.subSection || []).length > 0
        );
        if (!hasLectures) {
          return {
            canPublish: false,
            message:
              "Cannot publish yet: add at least one section with a lecture first.",
          };
        }
      }

      return createConfirmation({
        user,
        conversationId,
        action: "publish_or_unpublish_course",
        resourceType: "Course",
        resourceId: String(course._id),
        params: { courseId: String(course._id), targetStatus: args.targetStatus },
        summary: `Confirm changing "${course.courseName}" status to ${args.targetStatus}.`,
      });
    },
  },

  request_course_deletion: {
    description:
      "Inspect enrollment/payment dependencies and request explicit confirmation before deleting an owned course.",
    parametersSchema: z.object({
      courseId: z.string(),
    }),
    geminiDeclaration: {
      name: "request_course_deletion",
      description: "Request explicit confirmation to permanently delete an owned course.",
      parameters: {
        type: "OBJECT",
        properties: { courseId: { type: "STRING" } },
        required: ["courseId"],
      },
    },
    execute: async (args, user, { conversationId }) => {
      const course = await verifyInstructorCourse(args.courseId, user.id);
      const enrolledCount = (course.studentsEnrolled || []).length;
      const paidOrdersCount = await Payment.countDocuments({
        courses: course._id,
        status: "paid",
      });

      return createConfirmation({
        user,
        conversationId,
        action: "delete_owned_course",
        resourceType: "Course",
        resourceId: String(course._id),
        params: { courseId: String(course._id) },
        summary: `Confirm PERMANENT deletion of "${course.courseName}" (${enrolledCount} enrolled student(s), ${paidOrdersCount} paid order record(s) preserved).`,
      });
    },
  },

  // 5. Security, Password, Logout, Account Deletion
  open_password_change_form: {
    description:
      "Open the secure password change form in Settings. Never accept passwords in AI chat.",
    parametersSchema: z.object({}),
    geminiDeclaration: {
      name: "open_password_change_form",
      description: "Open Settings where the instructor can securely change their password.",
      parameters: { type: "OBJECT", properties: {} },
    },
    execute: async () => {
      return {
        message:
          "For security, passwords must be entered directly into the protected form in Settings (never in chat).",
        frontendAction: { type: "NAVIGATE", path: "/dashboard/settings" },
      };
    },
  },

  request_logout_confirmation: {
    description: "Request confirmation before logging out and clearing the instructor's session.",
    parametersSchema: z.object({}),
    geminiDeclaration: {
      name: "request_logout_confirmation",
      description: "Request confirmation to log out of SkillBridge.",
      parameters: { type: "OBJECT", properties: {} },
    },
    execute: async (_args, user, { conversationId }) => {
      return createConfirmation({
        user,
        conversationId,
        action: "logout_session",
        resourceType: "Session",
        resourceId: String(user.id),
        params: {},
        summary: "Confirm logging out of your SkillBridge Instructor session.",
      });
    },
  },

  request_account_deletion_review: {
    description:
      "Inspect owned courses, enrollments, and payment dependencies, then navigate to the secure account deletion interface.",
    parametersSchema: z.object({}),
    geminiDeclaration: {
      name: "request_account_deletion_review",
      description: "Review consequences of account deletion and open the secure deletion UI.",
      parameters: { type: "OBJECT", properties: {} },
    },
    execute: async (_args, user) => {
      const courses = await Course.find({ instructor: user.id })
        .select("courseName status studentsEnrolled")
        .lean();
      const publishedCount = courses.filter((c) => c.status === "Published").length;
      const totalEnrollments = courses.reduce(
        (s, c) => s + (c.studentsEnrolled?.length || 0),
        0
      );

      return {
        ownedCourses: courses.length,
        publishedCourses: publishedCount,
        totalEnrollments,
        message: `You own ${courses.length} course(s) (${publishedCount} published, ${totalEnrollments} total enrollments). Account deletion is permanent and must be confirmed manually in Settings by clicking "I want to delete my account" and typing DELETE MY ACCOUNT.`,
        frontendAction: { type: "NAVIGATE", path: "/dashboard/settings" },
      };
    },
  },
};

const getToolsForRole = (role) => {
  const normalized = String(role || "").toLowerCase();
  if (normalized === "instructor") return INSTRUCTOR_TOOLS;
  if (normalized === "student") return STUDENT_TOOLS;
  return {};
};

const executeTool = async ({ toolName, args, user, conversationId, correlationId }) => {
  const registry = getToolsForRole(user.accountType);
  const tool = registry[toolName];

  if (!tool) {
    await AuditLog.create({
      userId: user.id,
      role: user.accountType,
      action: `ai_tool:${toolName}`,
      status: "denied",
      correlationId,
      details: "Tool not in role allowlist",
    });
    throw new Error(`Unauthorized or unknown tool "${toolName}" for role ${user.accountType}`);
  }

  const parsed = tool.parametersSchema.safeParse(args || {});
  if (!parsed.success) {
    await AuditLog.create({
      userId: user.id,
      role: user.accountType,
      action: `ai_tool:${toolName}`,
      status: "failed",
      correlationId,
      details: "Argument validation failed",
    });
    throw new Error(
      `Invalid arguments for ${toolName}: ${parsed.error.issues[0]?.message || "invalid input"}`
    );
  }

  const result = await tool.execute(parsed.data, user, { conversationId, correlationId });

  await AuditLog.create({
    userId: user.id,
    role: user.accountType,
    action: `ai_tool:${toolName}`,
    status: "allowed",
    correlationId,
  });

  return result;
};

const executeConfirmedAction = async ({ confirmationId, user, approve }) => {
  const confirmation = await AIConfirmation.findOne({ confirmationId });
  if (!confirmation) {
    return { status: 404, success: false, message: "Confirmation not found or expired." };
  }

  if (String(confirmation.userId) !== String(user.id)) {
    await AuditLog.create({
      userId: user.id,
      role: user.accountType,
      action: `confirm:${confirmation.action}`,
      resourceId: confirmation.resourceId,
      status: "denied",
      details: "Cross-user confirmation attempt",
    });
    return { status: 403, success: false, message: "Not authorized for this confirmation." };
  }

  if (confirmation.status !== "pending") {
    return { status: 400, success: false, message: `Confirmation already ${confirmation.status}.` };
  }

  if (confirmation.expiresAt < new Date()) {
    confirmation.status = "expired";
    await confirmation.save();
    return { status: 400, success: false, message: "Confirmation has expired." };
  }

  if (!approve) {
    confirmation.status = "rejected";
    await confirmation.save();
    await AuditLog.create({
      userId: user.id,
      role: user.accountType,
      action: `confirm:${confirmation.action}`,
      resourceId: confirmation.resourceId,
      status: "rejected",
    });
    return { status: 200, success: true, rejected: true, message: "Action cancelled." };
  }

  let outcome = {};
  if (confirmation.action === "initiate_course_purchase") {
    outcome = {
      checkoutReady: true,
      courseIds: confirmation.params.courseIds,
      totalAmount: confirmation.params.totalAmount,
      message: "Confirmation approved. Opening secure Razorpay checkout.",
    };
  } else if (confirmation.action === "publish_or_unpublish_course") {
    const course = await Course.findById(confirmation.params.courseId);
    if (!course || String(course.instructor) !== String(user.id)) {
      return { status: 403, success: false, message: "Course ownership check failed." };
    }
    course.status = confirmation.params.targetStatus;
    await course.save();
    outcome = {
      courseId: String(course._id),
      courseName: course.courseName,
      status: course.status,
      syncEvents: ["instructorCourses"],
      message: `"${course.courseName}" is now ${course.status}.`,
    };
  } else if (confirmation.action === "delete_owned_course") {
    const course = await Course.findById(confirmation.params.courseId);
    if (!course || String(course.instructor) !== String(user.id)) {
      return { status: 403, success: false, message: "Course ownership check failed." };
    }
    await User.updateMany(
      { _id: { $in: course.studentsEnrolled || [] } },
      { $pull: { courses: course._id } }
    );
    await User.findByIdAndUpdate(course.instructor, { $pull: { courses: course._id } });
    if (course.category) {
      await Category.findByIdAndUpdate(course.category, { $pull: { courses: course._id } });
    }
    for (const secId of course.courseContent || []) {
      const sec = await Section.findById(secId);
      if (sec?.subSection?.length) {
        await SubSection.deleteMany({ _id: { $in: sec.subSection } });
      }
      await Section.findByIdAndDelete(secId);
    }
    await Course.findByIdAndDelete(course._id);
    outcome = {
      deletedCourseId: String(course._id),
      syncEvents: ["instructorCourses"],
      frontendAction: { type: "NAVIGATE", path: "/dashboard/my-courses" },
      message: `Course "${course.courseName}" has been permanently deleted.`,
    };
  } else if (confirmation.action === "logout_session") {
    outcome = {
      logoutReady: true,
      frontendAction: { type: "LOGOUT" },
      message: "Logging you out safely.",
    };
  }

  confirmation.status = "confirmed";
  await confirmation.save();

  await AuditLog.create({
    userId: user.id,
    role: user.accountType,
    action: `confirm:${confirmation.action}`,
    resourceId: confirmation.resourceId,
    status: "confirmed",
  });

  return { status: 200, success: true, action: confirmation.action, ...outcome };
};

module.exports = {
  STUDENT_TOOLS,
  INSTRUCTOR_TOOLS,
  getToolsForRole,
  executeTool,
  executeConfirmedAction,
};
