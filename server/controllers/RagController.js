const fs = require("fs");
const mongoose = require("mongoose");
const Course = require("../models/Course");
const RagDocument = require("../models/RagDocument");
const RagChunk = require("../models/RagChunk");
const {
  ingestCourseContent,
  syncCourseToRag,
  retrieveCourseChunks,
} = require("../ai/ragEngine");

exports.ingestDocument = async (req, res) => {
  try {
    const { courseId, title, sourceType = "instructor_note", content } = req.body;
    if (!courseId || !mongoose.Types.ObjectId.isValid(courseId)) {
      return res.status(400).json({ success: false, message: "Valid courseId is required" });
    }

    const course = await Course.findById(courseId);
    if (!course) {
      return res.status(404).json({ success: false, message: "Course not found" });
    }
    if (String(course.instructor) !== String(req.user.id) && req.user.accountType !== "Admin") {
      return res.status(403).json({ success: false, message: "Not authorized for this course" });
    }

    let extractedText = content || "";
    if (!extractedText && req.files?.document) {
      const file = req.files.document;
      const allowedExt = /\.(txt|md|json|csv)$/i;
      if (!allowedExt.test(file.name || "")) {
        return res.status(400).json({
          success: false,
          message: "Supported document formats: .txt, .md, .json, .csv",
        });
      }
      extractedText = fs.readFileSync(file.tempFilePath, "utf8");
    }

    if (!extractedText.trim()) {
      return res.status(400).json({ success: false, message: "Document content is required" });
    }

    const result = await ingestCourseContent({
      courseId,
      instructorId: course.instructor,
      title: title || req.files?.document?.name || "Course Document",
      sourceType,
      content: extractedText,
    });

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    console.error("RAG ingest error:", error);
    return res.status(500).json({ success: false, message: "Failed to ingest document" });
  }
};

exports.syncCourse = async (req, res) => {
  try {
    const { courseId } = req.params;
    const course = await Course.findById(courseId);
    if (!course) {
      return res.status(404).json({ success: false, message: "Course not found" });
    }
    if (String(course.instructor) !== String(req.user.id) && req.user.accountType !== "Admin") {
      return res.status(403).json({ success: false, message: "Not authorized" });
    }

    const result = await syncCourseToRag(courseId);
    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Failed to sync course content" });
  }
};

exports.listDocuments = async (req, res) => {
  try {
    const { courseId } = req.params;
    const course = await Course.findById(courseId).select("instructor").lean();
    if (!course) {
      return res.status(404).json({ success: false, message: "Course not found" });
    }
    if (String(course.instructor) !== String(req.user.id) && req.user.accountType !== "Admin") {
      return res.status(403).json({ success: false, message: "Not authorized" });
    }
    const docs = await RagDocument.find({ courseId }).sort({ createdAt: -1 }).lean();
    return res.status(200).json({ success: true, data: docs });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Failed to list documents" });
  }
};

exports.deleteDocument = async (req, res) => {
  try {
    const { documentId } = req.params;
    const doc = await RagDocument.findById(documentId);
    if (!doc) {
      return res.status(404).json({ success: false, message: "Document not found" });
    }
    if (String(doc.instructorId) !== String(req.user.id) && req.user.accountType !== "Admin") {
      return res.status(403).json({ success: false, message: "Not authorized" });
    }
    await RagChunk.deleteMany({ documentId: doc._id });
    await RagDocument.findByIdAndDelete(doc._id);
    return res.status(200).json({ success: true, message: "Document and chunks deleted" });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Failed to delete document" });
  }
};

exports.queryCourse = async (req, res) => {
  try {
    const { courseId, question } = req.body;
    if (!courseId || !mongoose.Types.ObjectId.isValid(courseId) || !question) {
      return res.status(400).json({
        success: false,
        message: "Valid courseId and question are required",
      });
    }

    const result = await retrieveCourseChunks({
      courseId,
      user: req.user,
      query: question,
    });

    if (!result.authorized) {
      return res.status(403).json({ success: false, message: result.error });
    }

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Failed to query course materials" });
  }
};
