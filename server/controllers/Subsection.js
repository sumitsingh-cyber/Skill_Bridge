const SubSection = require("../models/SubSection");
const Section = require("../models/Section");
const Course = require("../models/Course");
const { uploadImageToCloudinary } = require("../utils/imageUploader");

const ALLOWED_VIDEO_TYPES = [
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-matroska",
  "video/mpeg",
  "video/ogg",
];

const validateVideoFile = (video) => {
  if (
    video.mimetype &&
    !ALLOWED_VIDEO_TYPES.includes(video.mimetype.toLowerCase())
  ) {
    return "Unsupported video format. Please upload MP4, WebM, MOV, or MKV.";
  }
  if (video.size > 100 * 1024 * 1024) {
    return "Video file must be 100 MB or smaller.";
  }
  return null;
};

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

// ================= CREATE SUBSECTION =================
exports.createSubSection = async (req, res) => {
  try {
    const { sectionId, courseId, title, timeDuration, description } = req.body;
    const video = req.files?.video;

    if (!sectionId || !courseId || !title || !description || !video) {
      return res.status(400).json({
        success: false,
        message: "All fields are required",
      });
    }

    const { error } = await verifyCourseOwnership(courseId, req.user);
    if (error) {
      return res.status(error.status).json({
        success: false,
        message: error.message,
      });
    }

    const videoErr = validateVideoFile(video);
    if (videoErr) {
      return res.status(400).json({ success: false, message: videoErr });
    }

    const uploadDetails = await uploadImageToCloudinary(
      video,
      process.env.FOLDER_NAME
    );

    const resolvedDuration =
      timeDuration && String(timeDuration).trim()
        ? String(timeDuration).trim()
        : uploadDetails.duration
        ? String(Math.round(uploadDetails.duration))
        : "0";

    const subSection = await SubSection.create({
      title: title.trim(),
      timeDuration: resolvedDuration,
      description,
      videoUrl: uploadDetails.secure_url,
    });

    await Section.findByIdAndUpdate(sectionId, {
      $push: { subSection: subSection._id },
    });

    const updatedCourse = await Course.findById(courseId).populate({
      path: "courseContent",
      populate: { path: "subSection" },
    });

    return res.status(200).json({
      success: true,
      data: updatedCourse,
    });
  } catch (error) {
    console.error("CREATE SUBSECTION ERROR:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error.message,
    });
  }
};

// ================= UPDATE SUBSECTION =================
exports.updateSubSection = async (req, res) => {
  try {
    const {
      subSectionId,
      sectionId,
      courseId,
      title,
      description,
      timeDuration,
    } = req.body;

    if (!subSectionId || !sectionId || !courseId) {
      return res.status(400).json({
        success: false,
        message: "SubSection ID, Section ID, and Course ID are required",
      });
    }

    const { error } = await verifyCourseOwnership(courseId, req.user);
    if (error) {
      return res.status(error.status).json({
        success: false,
        message: error.message,
      });
    }

    const updateData = {};
    if (title) updateData.title = title.trim();
    if (description) updateData.description = description;
    if (timeDuration) updateData.timeDuration = String(timeDuration).trim();

    if (req.files?.video) {
      const video = req.files.video;
      const videoErr = validateVideoFile(video);
      if (videoErr) {
        return res.status(400).json({ success: false, message: videoErr });
      }
      const uploadDetails = await uploadImageToCloudinary(
        video,
        process.env.FOLDER_NAME
      );
      updateData.videoUrl = uploadDetails.secure_url;
      if (!timeDuration && uploadDetails.duration) {
        updateData.timeDuration = String(Math.round(uploadDetails.duration));
      }
    }

    const updatedSub = await SubSection.findByIdAndUpdate(
      subSectionId,
      updateData,
      { new: true }
    );
    if (!updatedSub) {
      return res.status(404).json({
        success: false,
        message: "SubSection not found",
      });
    }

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
      message: "Unable to update SubSection",
      error: error.message,
    });
  }
};

// ================= DELETE SUBSECTION =================
exports.deleteSubSection = async (req, res) => {
  try {
    const { subSectionId, sectionId, courseId } = req.body;

    if (!subSectionId || !sectionId || !courseId) {
      return res.status(400).json({
        success: false,
        message: "SubSection ID, Section ID, and Course ID are required",
      });
    }

    const { error } = await verifyCourseOwnership(courseId, req.user);
    if (error) {
      return res.status(error.status).json({
        success: false,
        message: error.message,
      });
    }

    await Section.findByIdAndUpdate(sectionId, {
      $pull: { subSection: subSectionId },
    });

    await SubSection.findByIdAndDelete(subSectionId);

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
      message: "Unable to delete SubSection",
      error: error.message,
    });
  }
};
