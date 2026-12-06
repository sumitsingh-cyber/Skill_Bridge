# SkillBridge AI — Architecture & Threat Model

## 1. System Architecture
```
React + Vite + Redux + Tailwind (Vercel)
   ├── Student Dashboard + AIAssistantWidget (Web Speech EN/HI) + LearningRoadmap + CodingPlayground (Monaco)
   ├── Instructor Dashboard + AIAssistantWidget + Analytics
   └── Admin Dashboard + Category/Course/User Management + AI Observability
         │ HTTPS / REST + JWT + Cookies
         ▼
Express 5 API Server (Render / Vercel Serverless)
   ├── Security Layer: Helmet, Strict CORS Allowlist, Rate Limiters, Zod Validation, Auth/Role Middleware
   ├── Agentic Orchestrator: Bounded Loop -> Role Tool Registry -> Server Confirmation Engine -> AuditLog & AIMetric
   ├── Learning Intelligence: Deterministic Skill Dependency DAG + Adaptive Mastery (<50% / 50-79% / >=80%)
   ├── Course-Grounded RAG: Ingestion -> Chunking -> Hashed Cosine + Keyword Hybrid Retrieval (Pre-Auth Filtered)
   ├── Isolated Execution: Judge0 HTTP Client (feature-flagged, hidden test cases never exposed to client)
   └── Payments: Server-side Razorpay Order + Payment Model + Timing-Safe HMAC + Webhook Replay Protection
         │
         ▼
MongoDB Atlas + Cloudinary Media Storage + Google Gemini (@google/genai) / Local Ollama
```

## 2. Threat Model & Mitigations
| Threat | Mitigation |
|---|---|
| Cross-role AI tool invocation | Separate `STUDENT_TOOLS` and `INSTRUCTOR_TOOLS` allowlists in `server/ai/toolRegistry.js`; server-resolved `req.user` |
| Indirect prompt injection via RAG docs | Untrusted-data framing in system prompt; AI cannot execute shell/JS/DB queries directly |
| Forged or replayed AI confirmations | `AIConfirmation` bound to `userId`, `action`, `resourceId`, 10-min TTL, single-use status check |
| Razorpay order-swap / replay | `Payment` model binds `razorpayOrderId` to `userId` & `courses`; `verifyPayment` & webhook verify HMAC via `timingSafeEqual` |
| Unauthorized course content / RAG access | `getFullCourseDetails` & `retrieveCourseChunks` enforce enrollment/instructor/admin ownership pre-retrieval |
| Untrusted code execution on API server | No `child_process`/`eval` in Express; delegated to isolated Judge0 service behind `CODING_ASSESSMENT_ENABLED` flag |
