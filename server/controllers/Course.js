const Course = require("../models/Course");
const Category = require("../models/category");
const User = require("../models/User");
const Section = require("../models/Section");
const SubSection = require("../models/SubSection");
const CourseProgress = require("../models/CourseProgress");
const mongoose = require("mongoose");
const { uploadImageToCloudinary } = require("../utils/imageUploader");

const ALLOWED_IMAGE_TYPES = [
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
];

const parseJsonArray = (val) => {
  if (Array.isArray(val)) return val;
  if (typeof val === "string") {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return val
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }
  return [];
};

// ================= CREATE COURSE =================
exports.createCourse = async (req, res) => {
  try {
    const {
      courseName,
      courseDescription,
      whatYouWillLearn,
      price,
      category,
      tag,
      instructions,
      status = "Draft",
    } = req.body;

    const thumbnail = req.files?.thumbnailImage;
    const effectiveWhatYouWillLearn =
      whatYouWillLearn && whatYouWillLearn !== "undefined"
        ? whatYouWillLearn
        : courseDescription;

    const numericPrice = Number(price);
    if (
      !courseName ||
      !courseDescription ||
      !effectiveWhatYouWillLearn ||
      price === undefined ||
      price === null ||
      price === "" ||
      Number.isNaN(numericPrice) ||
      numericPrice < 0 ||
      !category ||
      !thumbnail
    ) {
      return res.status(400).json({
        success: false,
        message: "Required fields missing or invalid",
      });
    }

    if (
      thumbnail.mimetype &&
      !ALLOWED_IMAGE_TYPES.includes(thumbnail.mimetype.toLowerCase())
    ) {
      return res.status(400).json({
        success: false,
        message: "Thumbnail must be a JPEG, PNG, WEBP, or GIF image",
      });
    }
    if (thumbnail.size > 5 * 1024 * 1024) {
      return res.status(400).json({
        success: false,
        message: "Thumbnail must be 5 MB or smaller",
      });
    }

    const instructorId = req.user.id;
    const instructor = await User.findById(instructorId);
    if (!instructor) {
      return res.status(404).json({
        success: false,
        message: "Instructor not found",
      });
    }

    const categoryDetails = await Category.findById(category);
    if (!categoryDetails) {
      return res.status(404).json({
        success: false,
        message: "Category not found",
      });
    }

    const uploadedThumbnail = await uploadImageToCloudinary(
      thumbnail,
      process.env.FOLDER_NAME
    );

    const parsedTags = parseJsonArray(tag);
    const parsedInstructions = parseJsonArray(instructions);
    const normalizedStatus = ["Draft", "Published"].includes(status)
      ? status
      : "Draft";

    const course = await Course.create({
      courseName: courseName.trim(),
      courseDescription,
      instructor: instructorId,
      whatYouWillLearn: effectiveWhatYouWillLearn,
      price: numericPrice,
      category: categoryDetails._id,
      tag: parsedTags,
      instructions: parsedInstructions,
      status: normalizedStatus,
      thumbnail: uploadedThumbnail.secure_url,
    });

    await User.findByIdAndUpdate(instructorId, {
      $push: { courses: course._id },
    });

    await Category.findByIdAndUpdate(categoryDetails._id, {
      $push: { courses: course._id },
    });

    return res.status(201).json({
      success: true,
      message: "Course created successfully",
      data: course,
    });
  } catch (error) {
    console.error("CREATE COURSE ERROR:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to create course",
    });
  }
};

// ================= GET COURSE DETAILS =================
exports.getCourseDetails = async (req, res) => {
  try {
    const { courseId } = req.body;

    if (!courseId || !mongoose.Types.ObjectId.isValid(courseId)) {
      return res.status(400).json({
        success: false,
        message: "Valid Course ID required",
      });
    }

    const course = await Course.findById(courseId)
      .populate({
        path: "instructor",
        select: "-password -token -resetPasswordExpires",
        populate: { path: "additionalDetails" },
      })
      .populate("category")
      .populate({
        path: "ratingAndReviews",
        populate: { path: "user", select: "firstName lastName Image" },
      })
      .populate({
        path: "courseContent",
        populate: {
          path: "subSection",
          select: "title timeDuration description",
        },
      })
      .lean();

    if (!course) {
      return res.status(404).json({
        success: false,
        message: "Course not found",
      });
    }

    return res.status(200).json({
      success: true,
      data: course,
    });
  } catch (error) {
    console.error("GET COURSE DETAILS ERROR:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch course details",
    });
  }
};

// ================= DELETE COURSE =================
exports.deleteCourse = async (req, res) => {
  try {
    const { courseId } = req.params

    const course = await Course.findById(courseId)
    if (!course) {
      return res.status(404).json({
        success: false,
        message: "Course not found",
      })
    }

    if (
      course.instructor.toString() !== req.user.id &&
      req.user.accountType !== "Admin"
    ) {
      return res.status(403).json({
        success: false,
        message: "Not authorized",
      })
    }

    // ✅ Remove from students
    await User.updateMany(
      { _id: { $in: course.studentsEnrolled || [] } },
      { $pull: { courses: courseId } }
    )

    // ✅ Remove from instructor
    await User.findByIdAndUpdate(course.instructor, {
      $pull: { courses: courseId },
    })

    // ✅🔥 Remove from category (IMPORTANT)
    await Category.findByIdAndUpdate(course.category, {
      $pull: { courses: courseId },
    })

    // ✅ Delete sections & subsections
    for (const sectionId of course.courseContent || []) {
      const section = await Section.findById(sectionId)
      if (section?.subSection?.length) {
        await SubSection.deleteMany({
          _id: { $in: section.subSection },
        })
      }
      await Section.findByIdAndDelete(sectionId)
    }

    await Course.findByIdAndDelete(courseId)

    return res.status(200).json({
      success: true,
      message: "Course deleted successfully",
    })
  } catch (error) {
    console.error("DELETE COURSE ERROR:", error)
    return res.status(500).json({
      success: false,
      message: "Server error",
    })
  }
}

// ================= SHOW ALL COURSES =================
exports.showAllCourses = async (req, res) => {
  try {
    const { search, category, page, limit } = req.query;
    const filter = {
      status: "Published",
      courseContent: { $exists: true, $not: { $size: 0 } },
    };

    if (search && String(search).trim()) {
      const escaped = String(search)
        .trim()
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const regex = new RegExp(escaped, "i");
      filter.$or = [{ courseName: regex }, { courseDescription: regex }, { tag: regex }];
    }

    if (category && mongoose.Types.ObjectId.isValid(category)) {
      filter.category = category;
    }

    let query = Course.find(filter, {
      courseName: true,
      price: true,
      thumbnail: true,
      instructor: true,
      category: true,
      ratingAndReviews: true,
      studentsEnrolled: true,
    })
      .populate("instructor", "firstName lastName")
      .populate("category", "name")
      .sort({ createdAt: -1 });

    if (limit) {
      const parsedLimit = Math.min(Math.max(parseInt(limit, 10) || 12, 1), 100);
      const parsedPage = Math.max(parseInt(page, 10) || 1, 1);
      query = query.skip((parsedPage - 1) * parsedLimit).limit(parsedLimit);
    }

    const courses = await query;

    return res.status(200).json({
      success: true,
      data: courses,
    });
  } catch (error) {
    console.error("SHOW ALL COURSES ERROR:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch courses",
    });
  }
};

// ================= EDIT COURSE =================
exports.editCourse = async (req, res) => {
  try {
    const { courseId } = req.body;
    if (!courseId || !mongoose.Types.ObjectId.isValid(courseId)) {
      return res.status(400).json({
        success: false,
        message: "Valid Course ID is required",
      });
    }

    const course = await Course.findById(courseId);
    if (!course) {
      return res.status(404).json({
        success: false,
        message: "Course not found",
      });
    }

    // Ownership check
    if (
      course.instructor.toString() !== req.user.id &&
      req.user.accountType !== "Admin"
    ) {
      return res.status(403).json({
        success: false,
        message: "Not authorized to edit this course",
      });
    }

    const updates = req.body;

    // Handle category change safely
    if (updates.category && updates.category !== course.category?.toString()) {
      if (!mongoose.Types.ObjectId.isValid(updates.category)) {
        return res.status(400).json({
          success: false,
          message: "Invalid category ID",
        });
      }
      const newCategory = await Category.findById(updates.category);
      if (!newCategory) {
        return res.status(404).json({
          success: false,
          message: "Target category not found",
        });
      }

      if (course.category) {
        await Category.findByIdAndUpdate(course.category, {
          $pull: { courses: course._id },
        });
      }
      await Category.findByIdAndUpdate(updates.category, {
        $addToSet: { courses: course._id },
      });

      course.category = updates.category;
    }

    // Explicit allowlist prevents mass-assignment of instructor / studentsEnrolled
    if (updates.courseName !== undefined) course.courseName = updates.courseName;
    if (updates.courseDescription !== undefined)
      course.courseDescription = updates.courseDescription;
    if (updates.whatYouWillLearn !== undefined)
      course.whatYouWillLearn = updates.whatYouWillLearn;
    if (updates.price !== undefined) {
      const numericPrice = Number(updates.price);
      if (Number.isNaN(numericPrice) || numericPrice < 0) {
        return res.status(400).json({
          success: false,
          message: "Price must be a non-negative number",
        });
      }
      course.price = numericPrice;
    }
    if (
      updates.status !== undefined &&
      ["Draft", "Published"].includes(updates.status)
    ) {
      course.status = updates.status;
    }

    if (updates.tag !== undefined) {
      course.tag = parseJsonArray(updates.tag);
    }

    if (updates.instructions !== undefined) {
      course.instructions = parseJsonArray(updates.instructions);
    }

    if (req.files?.thumbnailImage) {
      const thumb = req.files.thumbnailImage;
      if (
        thumb.mimetype &&
        !ALLOWED_IMAGE_TYPES.includes(thumb.mimetype.toLowerCase())
      ) {
        return res.status(400).json({
          success: false,
          message: "Thumbnail must be a JPEG, PNG, WEBP, or GIF image",
        });
      }
      if (thumb.size > 5 * 1024 * 1024) {
        return res.status(400).json({
          success: false,
          message: "Thumbnail must be 5 MB or smaller",
        });
      }
      const uploadedImage = await uploadImageToCloudinary(
        thumb,
        process.env.FOLDER_NAME
      );
      course.thumbnail = uploadedImage.secure_url;
    }

    await course.save();

    const updatedCourse = await Course.findById(course._id)
      .populate({
        path: "instructor",
        select: "-password -token -resetPasswordExpires",
        populate: { path: "additionalDetails" },
      })
      .populate("category")
      .populate({
        path: "courseContent",
        populate: { path: "subSection" },
      });

    return res.status(200).json({
      success: true,
      message: "Course updated successfully",
      data: updatedCourse,
    });
  } catch (error) {
    console.error("EDIT COURSE ERROR:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update course",
    });
  }
};

// ================= INSTRUCTOR COURSES =================
exports.getInstructorCourses = async (req, res) => {
  try {
    const instructorId = req.user.id;

    const courses = await Course.find({ instructor: instructorId })
      .populate({
        path: "courseContent",
        populate: { path: "subSection" },
      })
      .sort({
        createdAt: -1,
      });

    return res.status(200).json({
      success: true,
      data: courses,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to retrieve instructor courses",
    });
  }
};

// ================= FULL COURSE DETAILS =================
exports.getFullCourseDetails = async (req, res) => {
  try {
    const { courseId } = req.body;
    const userId = req.user.id;

    if (!courseId || !mongoose.Types.ObjectId.isValid(courseId)) {
      return res.status(400).json({
        success: false,
        message: "Valid Course ID is required",
      });
    }

    const courseDetails = await Course.findById(courseId)
      .populate({
        path: "courseContent",
        populate: {
          path: "subSection",
        },
      })
      .populate("instructor", "-password -token -resetPasswordExpires")
      .populate("category")
      .populate("ratingAndReviews");

    if (!courseDetails) {
      return res.status(404).json({
        success: false,
        message: "Course not found",
      });
    }

    const isInstructorOwner =
      courseDetails.instructor?._id?.toString() === userId.toString();
    const isAdminUser = req.user.accountType === "Admin";
    const isEnrolled = (courseDetails.studentsEnrolled || []).some(
      (id) => id.toString() === userId.toString()
    );

    if (!isEnrolled && !isInstructorOwner && !isAdminUser) {
      return res.status(403).json({
        success: false,
        message: "You must be enrolled in this course to access its content",
      });
    }

    const courseProgress = await CourseProgress.findOne({
      courseID: courseId,
      userId,
    });

    return res.status(200).json({
      success: true,
      data: {
        courseDetails,
        completedVideos: courseProgress?.completedVideos || [],
      },
    });
  } catch (error) {
    console.error("GET FULL COURSE DETAILS ERROR:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch course details",
    });
  }
};

