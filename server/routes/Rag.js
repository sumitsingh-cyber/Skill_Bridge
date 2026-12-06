const express = require("express");
const router = express.Router();
const { auth, isInstructorOrAdmin } = require("../middlewares/auth");
const {
  ingestDocument,
  syncCourse,
  listDocuments,
  deleteDocument,
  queryCourse,
} = require("../controllers/RagController");

router.use(auth);

router.post("/ingest", isInstructorOrAdmin, ingestDocument);
router.post("/sync/:courseId", isInstructorOrAdmin, syncCourse);
router.get("/documents/:courseId", isInstructorOrAdmin, listDocuments);
router.delete("/documents/:documentId", isInstructorOrAdmin, deleteDocument);
router.post("/query", queryCourse);

module.exports = router;
