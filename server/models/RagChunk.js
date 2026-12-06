const mongoose = require("mongoose");

const ragChunkSchema = new mongoose.Schema(
  {
    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "RagDocument",
      required: true,
      index: true,
    },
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
    },
    sectionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Section",
    },
    lessonId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "SubSection",
    },
    chunkIndex: {
      type: Number,
      required: true,
    },
    chunkHash: {
      type: String,
      required: true,
      index: true,
    },
    text: {
      type: String,
      required: true,
    },
    keywords: {
      type: [String],
      default: [],
    },
    embedding: {
      type: [Number],
      default: [],
    },
    embeddingModelVersion: {
      type: String,
      default: "tfidf-local-v1",
    },
    contentVersion: {
      type: Number,
      default: 1,
    },
  },
  { timestamps: true }
);

ragChunkSchema.index({ courseId: 1, chunkHash: 1 });

module.exports =
  mongoose.models.RagChunk || mongoose.model("RagChunk", ragChunkSchema);
