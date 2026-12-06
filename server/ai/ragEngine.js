const crypto = require("crypto");
const RagDocument = require("../models/RagDocument");
const RagChunk = require("../models/RagChunk");
const Course = require("../models/Course");

const STOP_WORDS = new Set([
  "the", "is", "at", "which", "on", "a", "an", "and", "or", "for", "to", "in",
  "of", "with", "that", "this", "it", "as", "by", "from", "are", "was", "be",
  "can", "will", "how", "what", "when", "where", "why", "who",
]);

const normalizeText = (raw = "") =>
  String(raw)
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

const extractKeywords = (text = "") => {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
  return [...new Set(words)];
};

const chunkText = (text, { chunkSize = 600, overlap = 100 } = {}) => {
  const clean = normalizeText(text);
  if (!clean) return [];
  if (clean.length <= chunkSize) return [clean];

  const chunks = [];
  let start = 0;
  while (start < clean.length) {
    const end = Math.min(clean.length, start + chunkSize);
    chunks.push(clean.slice(start, end).trim());
    if (end >= clean.length) break;
    start = Math.max(0, end - overlap);
  }
  return chunks.filter(Boolean);
};

/**
 * Lightweight deterministic 64-dim hashed bag-of-words embedding vector
 * so semantic/cosine similarity works offline on free-tier hosting without
 * loading multi-hundred-MB ML weights into serverless memory.
 */
const computeLocalEmbedding = (text = "", dims = 64) => {
  const vec = new Array(dims).fill(0);
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w));

  for (const token of tokens) {
    const hash = crypto.createHash("md5").update(token).digest();
    const idx = hash[0] % dims;
    const sign = hash[1] % 2 === 0 ? 1 : -1;
    vec[idx] += sign;
  }

  const norm = Math.sqrt(vec.reduce((s, v) => s + v * v, 0)) || 1;
  return vec.map((v) => v / norm);
};

const cosineSimilarity = (a = [], b = []) => {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return dot;
};

/**
 * Ingest course material into RagDocument + RagChunk with duplicate detection.
 */
const ingestCourseContent = async ({
  courseId,
  instructorId,
  sectionId = null,
  lessonId = null,
  title,
  sourceType = "instructor_note",
  content,
}) => {
  const normalized = normalizeText(content);
  if (!normalized) {
    throw new Error("Document content is empty");
  }

  const contentHash = crypto.createHash("sha256").update(normalized).digest("hex");

  const existingDoc = await RagDocument.findOne({ courseId, contentHash });
  if (existingDoc) {
    return { document: existingDoc, deduplicated: true, chunksCreated: 0 };
  }

  const doc = await RagDocument.create({
    courseId,
    instructorId,
    sectionId: sectionId || undefined,
    lessonId: lessonId || undefined,
    title: title || "Course Material",
    sourceType,
    contentHash,
    contentVersion: 1,
    chunkCount: 0,
  });

  const pieces = chunkText(normalized);
  const seenHashes = new Set();
  const chunkDocs = [];

  pieces.forEach((piece, index) => {
    const chunkHash = crypto.createHash("sha256").update(piece).digest("hex");
    if (seenHashes.has(chunkHash)) return;
    seenHashes.add(chunkHash);

    chunkDocs.push({
      documentId: doc._id,
      courseId,
      instructorId,
      sectionId: sectionId || undefined,
      lessonId: lessonId || undefined,
      chunkIndex: index,
      chunkHash,
      text: piece,
      keywords: extractKeywords(piece),
      embedding: computeLocalEmbedding(piece),
      embeddingModelVersion: "tfidf-local-v1",
      contentVersion: 1,
    });
  });

  if (chunkDocs.length > 0) {
    await RagChunk.insertMany(chunkDocs);
  }
  doc.chunkCount = chunkDocs.length;
  await doc.save();

  return { document: doc, deduplicated: false, chunksCreated: chunkDocs.length };
};

/**
 * Sync course description & all section/subsection text into RAG store.
 */
const syncCourseToRag = async (courseId) => {
  const course = await Course.findById(courseId)
    .populate({
      path: "courseContent",
      populate: { path: "subSection" },
    })
    .lean();

  if (!course) throw new Error("Course not found");

  const parts = [
    `Course: ${course.courseName}`,
    `Description: ${course.courseDescription || ""}`,
    `What You Will Learn: ${course.whatYouWillLearn || ""}`,
  ];
  for (const sec of course.courseContent || []) {
    parts.push(`Section: ${sec.sectionName}`);
    for (const sub of sec.subSection || []) {
      parts.push(`Lesson: ${sub.title} — ${sub.description || ""}`);
    }
  }

  return ingestCourseContent({
    courseId: course._id,
    instructorId: course.instructor,
    title: `${course.courseName} — Curriculum`,
    sourceType: "course_description",
    content: parts.join("\n"),
  });
};

/**
 * Check if user is authorized to retrieve protected RAG content for a course.
 */
const isUserAuthorizedForCourseRag = async (courseId, user) => {
  const course = await Course.findById(courseId).select("instructor studentsEnrolled status").lean();
  if (!course) return { authorized: false, reason: "Course not found" };

  if (user.accountType === "Admin") return { authorized: true, course };
  if (String(course.instructor) === String(user.id)) return { authorized: true, course };

  const isEnrolled = (course.studentsEnrolled || []).some(
    (id) => String(id) === String(user.id)
  );
  if (isEnrolled) return { authorized: true, course };

  return {
    authorized: false,
    reason: "You must be enrolled in this course (or be its instructor) to query course materials.",
  };
};

/**
 * Hybrid retrieval (cosine similarity + keyword overlap) with pre-retrieval authorization.
 */
const retrieveCourseChunks = async ({ courseId, user, query, topK = 4, minScore = 0.12 }) => {
  const start = Date.now();
  const authCheck = await isUserAuthorizedForCourseRag(courseId, user);
  if (!authCheck.authorized) {
    return {
      authorized: false,
      error: authCheck.reason,
      chunks: [],
      latencyMs: Date.now() - start,
    };
  }

  let chunks = await RagChunk.find({ courseId })
    .populate("documentId", "title sourceType")
    .lean();

  // Auto-sync course curriculum on first query if no chunks exist yet
  if (chunks.length === 0) {
    await syncCourseToRag(courseId);
    chunks = await RagChunk.find({ courseId })
      .populate("documentId", "title sourceType")
      .lean();
  }

  const queryVec = computeLocalEmbedding(query);
  const queryKeywords = new Set(extractKeywords(query));

  const scored = chunks
    .map((chunk) => {
      const sim = cosineSimilarity(queryVec, chunk.embedding || []);
      const chunkKw = chunk.keywords || [];
      const overlapCount = chunkKw.filter((k) => queryKeywords.has(k)).length;
      const kwScore =
        queryKeywords.size > 0 ? overlapCount / Math.max(1, queryKeywords.size) : 0;
      const hybridScore = 0.65 * sim + 0.35 * kwScore;
      return { chunk, score: hybridScore };
    })
    .filter((item) => item.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  return {
    authorized: true,
    chunks: scored.map(({ chunk, score }) => ({
      chunkId: chunk._id,
      documentId: chunk.documentId?._id || chunk.documentId,
      documentTitle: chunk.documentId?.title || "Course Material",
      sourceType: chunk.documentId?.sourceType || "course_description",
      sectionId: chunk.sectionId || null,
      lessonId: chunk.lessonId || null,
      score: Math.round(score * 1000) / 1000,
      text: chunk.text,
    })),
    latencyMs: Date.now() - start,
  };
};

module.exports = {
  normalizeText,
  chunkText,
  computeLocalEmbedding,
  cosineSimilarity,
  ingestCourseContent,
  syncCourseToRag,
  isUserAuthorizedForCourseRag,
  retrieveCourseChunks,
};
