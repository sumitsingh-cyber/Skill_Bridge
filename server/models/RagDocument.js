const mongoose = require("mongoose");

const ragDocumentSchema = new mongoose.Schema(
  {
    courseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Course",
      required: true,
      index: true,
    },
    instructorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    sectionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Section",
    },
    lessonId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "SubSection",
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    sourceType: {
      type: String,
      enum: ["course_description", "lesson_text", "instructor_note", "document", "transcript", "assignment"],
      default: "instructor_note",
    },
    contentHash: {
      type: String,
      required: true,
      index: true,
    },
    contentVersion: {
      type: Number,
      default: 1,
    },
    chunkCount: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true }
);

ragDocumentSchema.index({ courseId: 1, contentHash: 1 });

module.exports =
  mongoose.models.RagDocument ||
  mongoose.model("RagDocument", ragDocumentSchema);
