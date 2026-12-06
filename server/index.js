require("dotenv").config();
const os = require("os");
const express = require("express");
const mongoose = require("mongoose");
const helmet = require("helmet");
const app = express();

const userRoutes = require("./routes/User");
const profileRoutes = require("./routes/Profile");
const paymentRoutes = require("./routes/Payments");
const courseRoutes = require("./routes/Course");
const contactRoutes = require("./routes/Contact");
const adminRoutes = require("./routes/Admin");
const aiRoutes = require("./routes/AI");
const learningRoutes = require("./routes/Learning");
const ragRoutes = require("./routes/Rag");
const analyticsRoutes = require("./routes/Analytics");
const observabilityRoutes = require("./routes/Observability");
const { getHealth, getReadiness } = require("./controllers/ObservabilityController");

const database = require("./config/database");
const cookieParser = require("cookie-parser");
const cors = require("cors");
const { cloudinaryConnect } = require("./config/cloudinary");
const fileUpload = require("express-fileupload");
const { seedDefaultAdmin } = require("./utils/seedAdmin");
const { createRateLimiter } = require("./middlewares/rateLimiter");
const { errorHandler } = require("./middlewares/errorHandler");

const PORT = process.env.PORT || 4000;

// Allowed origins
const ALLOWED_ORIGINS = [
  "https://skill-bridge-ruddy-beta.vercel.app",
  "https://skill-bridge-lemon.vercel.app",
  "https://skill-bridge-sumit-singhs-projects-140ed6ee.vercel.app",
  "http://localhost:5173",
  "http://localhost:3000",
];

if (process.env.FRONTEND_URL) {
  const frontendUrl = process.env.FRONTEND_URL.trim().replace(/\/$/, "");
  if (frontendUrl && !ALLOWED_ORIGINS.includes(frontendUrl)) {
    ALLOWED_ORIGINS.push(frontendUrl);
  }
}

if (process.env.ALLOWED_ORIGINS) {
  process.env.ALLOWED_ORIGINS.split(",").forEach((o) => {
    const trimmed = o.trim().replace(/\/$/, "");
    if (trimmed && !ALLOWED_ORIGINS.includes(trimmed)) ALLOWED_ORIGINS.push(trimmed);
  });
}

// Connect DB, then provision admin if not already present
const dbReady = database
  .connect()
  .then(async () => {
    await seedDefaultAdmin();
  })
  .catch((err) => {
    console.error("Initial DB connection error:", err.message);
  });

// Security headers
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

// Ensure DB is connected before handling API requests (important for serverless cold starts)
app.use("/api", async (req, res, next) => {
  if (mongoose.connection.readyState !== 1) {
    await dbReady;
  }
  next();
});

// Middlewares — preserve rawBody for Razorpay webhook signature verification
app.use(
  express.json({
    limit: "2mb",
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  })
);
app.use(cookieParser());

// CORS configuration — allowlist only (no wildcard *.vercel.app)
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (mobile apps, server-to-server, webhooks)
      if (!origin) return callback(null, true);

      const normalizedOrigin = origin.replace(/\/$/, "");
      const isLocal =
        /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(normalizedOrigin);
      const isExplicitlyAllowed = ALLOWED_ORIGINS.includes(normalizedOrigin);

      if (isLocal || isExplicitlyAllowed) {
        return callback(null, true);
      }

      return callback(new Error("Not allowed by CORS"));
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With", "Accept"],
    optionsSuccessStatus: 200,
  })
);

app.use(
  fileUpload({
    useTempFiles: true,
    tempFileDir: os.tmpdir(),
    limits: { fileSize: 100 * 1024 * 1024 }, // 100 MB limit for lecture videos
    abortOnLimit: true,
  })
);

// Cloudinary
cloudinaryConnect();

// Rate limiters
const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: "Too many authentication attempts. Please try again later.",
});
const paymentLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: "Too many payment requests. Please try again later.",
});

const aiLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 80,
  message: "Too many AI requests. Please wait a few minutes.",
});

// Routes
app.use("/api/v1/auth", authLimiter, userRoutes);
app.use("/api/v1/profile", profileRoutes);
app.use("/api/v1/course", courseRoutes);
app.use("/api/v1/payment", paymentLimiter, paymentRoutes);
app.use("/api/v1/reach", contactRoutes);
app.use("/api/v1/admin", adminRoutes);
app.use("/api/v1/ai", aiLimiter, aiRoutes);
app.use("/api/v1/learning", learningRoutes);
app.use("/api/v1/rag", ragRoutes);
app.use("/api/v1/analytics", analyticsRoutes);
app.use("/api/v1/observability", observabilityRoutes);

// Health & Readiness checks
app.get("/api/v1/health", getHealth);
app.get("/api/v1/ready", getReadiness);

// Health check
app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "SkillBridge backend is running 🚀",
    environment: process.env.NODE_ENV || "development",
  });
});

// Centralized error handler
app.use(errorHandler);

// Start server (Render / Railway / local)
if (process.env.VERCEL !== "1") {
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

module.exports = app;
