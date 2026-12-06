const Razorpay = require("razorpay");

let instance;
let cachedKeyId = "";
let cachedKeySecret = "";

const cleanEnv = (val) =>
  String(val || "")
    .trim()
    .replace(/^["']|["']$/g, "");

const getRazorpayKeyId = () =>
  cleanEnv(process.env.RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY);

const getRazorpayKeySecret = () =>
  cleanEnv(process.env.RAZORPAY_KEY_SECRET || process.env.RAZORPAY_SECRET);

const getRazorpayWebhookSecret = () =>
  cleanEnv(process.env.RAZORPAY_WEBHOOK_SECRET);

const getInstance = () => {
  const key_id = getRazorpayKeyId();
  const key_secret = getRazorpayKeySecret();

  if (!key_id || !key_secret) {
    throw new Error(
      "RAZORPAY_KEY_ID (or RAZORPAY_KEY) and RAZORPAY_KEY_SECRET (or RAZORPAY_SECRET) env vars are required"
    );
  }

  if (!instance || cachedKeyId !== key_id || cachedKeySecret !== key_secret) {
    instance = new Razorpay({ key_id, key_secret });
    cachedKeyId = key_id;
    cachedKeySecret = key_secret;
  }
  return instance;
};

module.exports = {
  getInstance,
  getRazorpayKeyId,
  getRazorpayKeySecret,
  getRazorpayWebhookSecret,
};
