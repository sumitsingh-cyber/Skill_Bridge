const mongoose = require("mongoose");

const milestoneSchema = new mongoose.Schema(
  {
    order: { type: Number, required: true },
    skill: { type: String, required: true },
    prerequisites: { type: [String], default: [] },
    estimatedHours: { type: Number, default: 10 },
    status: {
      type: String,
      enum: ["completed", "in_progress", "locked", "recommended"],
      default: "recommended",
    },
    matchedCourses: [
      {
        courseId: { type: mongoose.Schema.Types.ObjectId, ref: "Course" },
        courseName: String,
        price: Number,
        thumbnail: String,
      },
    ],
    reason: { type: String, default: "" },
  },
  { _id: false }
);

const learningRoadmapSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    targetCareer: {
      type: String,
      required: true,
    },
    targetDays: {
      type: Number,
      default: 60,
    },
    dailyHours: {
      type: Number,
      default: 2,
    },
    budgetInr: {
      type: Number,
      default: 1000,
    },
    knownSkills: {
      type: [String],
      default: [],
    },
    missingSkills: {
      type: [String],
      default: [],
    },
    totalEstimatedHours: {
      type: Number,
      default: 0,
    },
    totalSelectedCost: {
      type: Number,
      default: 0,
    },
    milestones: {
      type: [milestoneSchema],
      default: [],
    },
    weeklyPlan: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
  },
  { timestamps: true }
);

learningRoadmapSchema.index({ userId: 1, updatedAt: -1 });

module.exports =
  mongoose.models.LearningRoadmap ||
  mongoose.model("LearningRoadmap", learningRoadmapSchema);
