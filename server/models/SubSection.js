const mongoose = require("mongoose");

const SubSectionSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
    trim: true,
  },
  timeDuration: {
    type: String,
    default: "0",
  },
  description: {
    type: String,
    required: true,
  },
  videoUrl: {
    type: String,
    default: "",
  },
  lessonType: {
    type: String,
    enum: ["video", "text", "quiz", "assignment"],
    default: "video",
  },
  textContent: {
    type: String,
    default: "",
  },
  quizQuestions: [
    {
      question: String,
      options: [String],
      correctIndex: Number,
      explanation: String,
    },
  ],
  assignmentPrompt: {
    type: String,
    default: "",
  },
  resourceUrl: {
    type: String,
    default: "",
  },
});

module.exports =
  mongoose.models.SubSection || mongoose.model("SubSection", SubSectionSchema);
