const express = require("express");
const router = express.Router();
const { auth, isAdmin } = require("../middlewares/auth");
const { getAIMetricsSummary } = require("../controllers/ObservabilityController");

router.get("/metrics", auth, isAdmin, getAIMetricsSummary);

module.exports = router;
