const jwt = require("jsonwebtoken");
require("dotenv").config();
const User = require("../models/User");

// ================ AUTH MIDDLEWARE ================
exports.auth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization || req.header("Authorization");
    let token = null;

    if (authHeader && authHeader.startsWith("Bearer ")) {
      token = authHeader.split(" ")[1];
    } else if (req.cookies?.Token || req.cookies?.token) {
      token = req.cookies.Token || req.cookies.token;
    } else if (req.body?.token) {
      token = req.body.token;
    } else if (authHeader) {
      token = authHeader;
    }

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Authentication token is missing. Please log in.",
      });
    }

    // Strip accidental quotes or whitespace from serialized storage
    token = String(token).replace(/^["']|["']$/g, "").trim();

    const secret = process.env.JWT_SECRET;
    if (!secret) {
      console.error("CRITICAL: JWT_SECRET environment variable is not set");
      return res.status(500).json({
        success: false,
        message: "Server configuration error. Please contact support.",
      });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, secret);
    } catch (err) {
      if (err.name === "TokenExpiredError") {
        return res.status(401).json({
          success: false,
          message: "Session expired. Please log in again.",
        });
      }
      return res.status(401).json({
        success: false,
        message: "Invalid token. Please log in again.",
      });
    }

    const dbUser = await User.findById(decoded.id || decoded._id).select(
      "_id email accountType"
    );
    if (!dbUser) {
      return res.status(401).json({
        success: false,
        message: "User account no longer exists. Please log in again.",
      });
    }

    req.user = {
      id: dbUser._id.toString(),
      _id: dbUser._id,
      email: dbUser.email,
      accountType: dbUser.accountType,
    };

    next();
  } catch (error) {
    console.error("auth middleware error:", error);
    return res.status(401).json({
      success: false,
      message: "Invalid or expired token. Please log in again.",
    });
  }
};

const requireRole = (expectedRole, label) => async (req, res, next) => {
  try {
    let role = req.user?.accountType?.toLowerCase();
    if (!role && req.user?.id) {
      const dbUser = await User.findById(req.user.id).select("accountType");
      role = dbUser?.accountType?.toLowerCase();
    }

    if (role !== expectedRole) {
      return res.status(403).json({
        success: false,
        message: `Access forbidden: ${label} access only`,
      });
    }
    next();
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "User role cannot be verified",
    });
  }
};

exports.isStudent = requireRole("student", "Student");
exports.isInstructor = requireRole("instructor", "Instructor");
exports.isAdmin = requireRole("admin", "Admin");

exports.isInstructorOrAdmin = async (req, res, next) => {
  try {
    let role = req.user?.accountType?.toLowerCase();
    if (!role && req.user?.id) {
      const dbUser = await User.findById(req.user.id).select("accountType");
      role = dbUser?.accountType?.toLowerCase();
    }
    if (role !== "instructor" && role !== "admin") {
      return res.status(403).json({
        success: false,
        message: "Access forbidden: Instructor or Admin access only",
      });
    }
    next();
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "User role cannot be verified",
    });
  }
};
