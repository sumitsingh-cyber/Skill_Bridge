const mongoose = require("mongoose");

const topicMasterySchema = new mongoose.Schema(
  {
    topic: { type: String, required: true, trim: true },
    masteryScore: { type: Number, default: 0, min: 0, max: 100 },
    attemptsCount: { type: Number, default: 0 },
    correctCount: { type: Number, default: 0 },
    totalQuestions: { type: Number, default: 0 },
    repeatedMistakes: { type: Number, default: 0 },
    difficultyLevel: {
      type: String,
      enum: ["Beginner", "Intermediate", "Advanced"],
      default: "Beginner",
    },
    recommendation: {
      type: String,
      enum: ["foundational_revision", "additional_practice", "next_topic"],
      default: "foundational_revision",
    },
    recommendationReason: { type: String, default: "" },
    nextRevisionAt: { type: Date },
    lastPracticedAt: { type: Date },
  },
  { _id: false }
);

const skillProfileSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
      index: true,
    },
    targetCareer: {
      type: String,
      default: "MERN Stack Developer",
    },
    knownSkills: {
      type: [String],
      default: [],
    },
    dailyStudyHours: {
      type: Number,
      default: 2,
      min: 0.5,
      max: 16,
    },
    budgetInr: {
      type: Number,
      default: 2000,
      min: 0,
    },
    topicMastery: {
      type: [topicMasterySchema],
      default: [],
    },
    streakDays: {
      type: Number,
      default: 0,
    },
    lastActiveDate: {
      type: Date,
    },
  },
  { timestamps: true }
);

module.exports =
  mongoose.models.SkillProfile ||
  mongoose.model("SkillProfile", skillProfileSchema);
