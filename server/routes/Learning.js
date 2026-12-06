const express = require("express");
const router = express.Router();
const { auth, isStudent } = require("../middlewares/auth");
const {
  getCareerPaths,
  getMyRoadmapAndProfile,
  generateRoadmap,
  submitAssessment,
} = require("../controllers/LearningController");

router.get("/careers", getCareerPaths);
router.get("/roadmap", auth, isStudent, getMyRoadmapAndProfile);
router.post("/roadmap", auth, isStudent, generateRoadmap);
router.post("/assessment", auth, isStudent, submitAssessment);

module.exports = router;
