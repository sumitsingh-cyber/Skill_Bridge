const Section = require("../models/Section");
const SubSection = require("../models/SubSection");
const Course = require("../models/Course");

const verifyCourseOwnership = async (courseId, user) => {
  const course = await Course.findById(courseId);
  if (!course) {
    return { error: { status: 404, message: "Course not found" } };
  }
  if (
    course.instructor.toString() !== user.id &&
    user.accountType !== "Admin"
  ) {
    return {
      error: { status: 403, message: "Not authorized to modify this course" },
    };
  }
  return { course };
};

// ================= CREATE SECTION =================
exports.createSection = async (req, res) => {
  try {
    const { sectionName, courseId } = req.body;

    if (!sectionName || !courseId) {
      return res.status(400).json({
        success: false,
        message: "Section name and Course ID required",
      });
    }

    const { error } = await verifyCourseOwnership(courseId, req.user);
    if (error) {
      return res.status(error.status).json({
        success: false,
        message: error.message,
      });
    }

    const newSection = await Section.create({
      sectionName: sectionName.trim(),
      subSection: [],
    });

    const updatedCourse = await Course.findByIdAndUpdate(
      courseId,
      { $push: { courseContent: newSection._id } },
      { new: true }
    ).populate({
      path: "courseContent",
      populate: { path: "subSection" },
    });

    return res.status(200).json({
      success: true,
      data: updatedCourse,
    });
  } catch (error) {
    console.error("CREATE SECTION ERROR:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to create section",
      error: error.message,
    });
  }
};

// ================= UPDATE SECTION =================
exports.updateSection = async (req, res) => {
  try {
    const { sectionName, sectionId, courseId } = req.body;

    if (!sectionName || !sectionId) {
      return res.status(400).json({
        success: false,
        message: "Section name and Section ID required",
      });
    }

    const targetCourse = courseId
      ? await Course.findById(courseId)
      : await Course.findOne({ courseContent: sectionId });

    if (!targetCourse) {
      return res.status(404).json({
        success: false,
        message: "Course not found",
      });
    }

    if (
      targetCourse.instructor.toString() !== req.user.id &&
      req.user.accountType !== "Admin"
    ) {
      return res.status(403).json({
        success: false,
        message: "Not authorized to modify this section",
      });
    }

    const updatedSection = await Section.findByIdAndUpdate(
      sectionId,
      { sectionName: sectionName.trim() },
      { new: true }
    );

    if (!updatedSection) {
      return res.status(404).json({
        success: false,
        message: "Section not found",
      });
    }

    const updatedCourse = await Course.findById(targetCourse._id).populate({
      path: "courseContent",
      populate: { path: "subSection" },
    });

    return res.status(200).json({
      success: true,
      data: updatedCourse,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to update section",
      error: error.message,
    });
  }
};

// ================= DELETE SECTION =================
exports.deleteSection = async (req, res) => {
  try {
    const { sectionId, courseId } = req.body;

    if (!sectionId || !courseId) {
      return res.status(400).json({
        success: false,
        message: "Section ID and Course ID required",
      });
    }

    const { error } = await verifyCourseOwnership(courseId, req.user);
    if (error) {
      return res.status(error.status).json({
        success: false,
        message: error.message,
      });
    }

    const section = await Section.findById(sectionId);
    if (!section) {
      return res.status(404).json({
        success: false,
        message: "Section not found",
      });
    }

    // Remove section reference from course
    await Course.findByIdAndUpdate(courseId, {
      $pull: { courseContent: sectionId },
    });

    // Delete all subsections under this section
    await SubSection.deleteMany({
      _id: { $in: section.subSection },
    });

    // Delete the section itself
    await Section.findByIdAndDelete(sectionId);

    // Return updated course
    const updatedCourse = await Course.findById(courseId).populate({
      path: "courseContent",
      populate: { path: "subSection" },
    });

    return res.status(200).json({
      success: true,
      data: updatedCourse,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to delete section",
      error: error.message,
    });
  }
};
