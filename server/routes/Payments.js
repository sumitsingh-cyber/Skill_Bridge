const express = require("express");
const router = express.Router();

const {
  capturePayment,
  verifyPayment,
  sendPaymentSuccessEmail,
  razorpayWebhook,
  getPurchaseHistory,
} = require("../controllers/Payments");
const { auth, isStudent } = require("../middlewares/auth");

router.post("/capturePayment", auth, isStudent, capturePayment);
router.post("/verifyPayment", auth, isStudent, verifyPayment);
router.post("/sendPaymentSuccessEmail", auth, isStudent, sendPaymentSuccessEmail);
router.get("/history", auth, isStudent, getPurchaseHistory);

// Razorpay server-to-server webhook (verified via HMAC signature + rawBody)
router.post("/webhook", razorpayWebhook);

module.exports = router;
