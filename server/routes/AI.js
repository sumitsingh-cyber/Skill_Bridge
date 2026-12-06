const express = require("express");
const router = express.Router();
const { auth } = require("../middlewares/auth");
const {
  chat,
  confirmAction,
  getConversations,
  getConversationById,
  deleteConversation,
  getExecutionPlans,
  approveAndExecutePlan,
  controlExecutionPlan,
} = require("../controllers/AIController");

router.use(auth);

router.post("/chat", chat);
router.post("/confirm", confirmAction);
router.get("/conversations", getConversations);
router.get("/conversations/:id", getConversationById);
router.delete("/conversations/:id", deleteConversation);
router.get("/plans", getExecutionPlans);
router.post("/plans/:planId/approve", approveAndExecutePlan);
router.post("/plans/:planId/action", controlExecutionPlan);

module.exports = router;
