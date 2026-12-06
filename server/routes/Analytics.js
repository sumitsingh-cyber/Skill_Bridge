const express = require("express");
const router = express.Router();
const { auth, isInstructor } = require("../middlewares/auth");
const {
  getInstructorAnalytics,
  askAnalyticsQuestion,
} = require("../controllers/AnalyticsController");

router.use(auth, isInstructor);

router.get("/instructor", getInstructorAnalytics);
router.post("/instructor/ask", askAnalyticsQuestion);

module.exports = router;
