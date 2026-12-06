/**
 * Centralized Express error-handling middleware.
 */
exports.errorHandler = (err, req, res, _next) => {
  console.error("Unhandled server error:", err?.message || err);

  if (err?.name === "CastError") {
    return res.status(400).json({
      success: false,
      message: "Invalid resource identifier",
    });
  }

  if (err?.name === "ValidationError") {
    return res.status(400).json({
      success: false,
      message: err.message || "Validation failed",
    });
  }

  if (err?.code === 11000) {
    return res.status(409).json({
      success: false,
      message: "Duplicate record already exists",
    });
  }

  const statusCode = err?.statusCode || err?.status || 500;
  return res.status(statusCode).json({
    success: false,
    message:
      statusCode >= 500 && process.env.NODE_ENV === "production"
        ? "Internal server error"
        : err?.message || "Internal server error",
  });
};
