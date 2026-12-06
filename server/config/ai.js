const { GoogleGenAI } = require("@google/genai");
const AIMetric = require("../models/AIMetric");

const DEFAULT_GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.5-flash",
];

const getAIConfig = () => ({
  enabled: process.env.AI_CHAT_ENABLED !== "false",
  provider: (process.env.AI_PROVIDER || "gemini").toLowerCase(),
  geminiApiKey: process.env.GEMINI_API_KEY || "",
  geminiModel: process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODELS[0],
  ollamaBaseUrl: process.env.OLLAMA_BASE_URL || "http://localhost:11434",
  ollamaModel: process.env.OLLAMA_MODEL || "llama3.1",
  maxToolSteps: Math.min(parseInt(process.env.AI_MAX_TOOL_STEPS, 10) || 5, 8),
  timeoutMs: Math.min(parseInt(process.env.AI_REQUEST_TIMEOUT_MS, 10) || 25000, 60000),
  dailyUserLimit: parseInt(process.env.AI_DAILY_USER_LIMIT, 10) || 50,
  ragEnabled: process.env.RAG_ENABLED !== "false",
  voiceEnabled: process.env.VOICE_ENABLED !== "false",
  codingEnabled: process.env.CODING_ASSESSMENT_ENABLED === "true",
  observabilityEnabled: process.env.AI_OBSERVABILITY_ENABLED !== "false",
});

let genAIClient = null;
const getGeminiClient = () => {
  const { geminiApiKey } = getAIConfig();
  if (!geminiApiKey) return null;
  if (!genAIClient) {
    genAIClient = new GoogleGenAI({ apiKey: geminiApiKey });
  }
  return genAIClient;
};

const checkDailyUserQuota = async (userId) => {
  const { dailyUserLimit } = getAIConfig();
  if (!dailyUserLimit || dailyUserLimit <= 0) return { allowed: true, used: 0, limit: 0 };

  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const used = await AIMetric.countDocuments({
    userId,
    createdAt: { $gte: startOfDay },
    status: { $in: ["success", "failed"] },
  });

  return {
    allowed: used < dailyUserLimit,
    used,
    limit: dailyUserLimit,
  };
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const withTimeoutAndRetry = async (fn, { timeoutMs = 25000, retries = 2, signal } = {}) => {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (signal?.aborted) {
      throw new Error("Request cancelled");
    }
    try {
      const result = await Promise.race([
        fn(),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("AI provider request timed out")), timeoutMs)
        ),
      ]);
      return result;
    } catch (err) {
      lastErr = err;
      const msg = String(err?.message || "");
      const isRetryable =
        msg.includes("429") ||
        msg.includes("503") ||
        msg.includes("timed out") ||
        msg.includes("ECONNRESET");
      if (!isRetryable || attempt === retries) break;
      await sleep(400 * Math.pow(2, attempt));
    }
  }
  throw lastErr;
};

/**
 * Call Gemini with optional function declarations or Ollama fallback.
 * Returns { text, functionCalls, usage: { promptTokens, completionTokens, totalTokens }, model, provider }.
 */
const generateModelResponse = async ({
  systemInstruction,
  contents,
  tools = [],
  signal,
}) => {
  const cfg = getAIConfig();

  if (cfg.provider === "ollama") {
    const messages = [
      { role: "system", content: systemInstruction },
      ...contents.map((c) => ({
        role: c.role === "model" ? "assistant" : "user",
        content: typeof c.parts?.[0]?.text === "string" ? c.parts[0].text : JSON.stringify(c.parts),
      })),
    ];

    const data = await withTimeoutAndRetry(
      async () => {
        const res = await fetch(`${cfg.ollamaBaseUrl}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ model: cfg.ollamaModel, messages, stream: false }),
          signal,
        });
        if (!res.ok) throw new Error(`Ollama error ${res.status}`);
        return res.json();
      },
      { timeoutMs: cfg.timeoutMs, retries: 1, signal }
    );

    return {
      text: data?.message?.content || "",
      functionCalls: [],
      usage: {
        promptTokens: data?.prompt_eval_count || 0,
        completionTokens: data?.eval_count || 0,
        totalTokens: (data?.prompt_eval_count || 0) + (data?.eval_count || 0),
      },
      model: cfg.ollamaModel,
      provider: "ollama",
    };
  }

  const client = getGeminiClient();
  if (!client) {
    return null; // Signals caller to use deterministic fallback
  }

  const candidateModels = [
    cfg.geminiModel,
    ...DEFAULT_GEMINI_MODELS.filter((m) => m !== cfg.geminiModel),
  ];

  let lastError = null;
  for (const modelName of candidateModels) {
    try {
      const response = await withTimeoutAndRetry(
        () =>
          client.models.generateContent({
            model: modelName,
            contents,
            config: {
              systemInstruction,
              temperature: 0.3,
              ...(tools.length > 0 ? { tools: [{ functionDeclarations: tools }] } : {}),
            },
          }),
        { timeoutMs: cfg.timeoutMs, retries: 1, signal }
      );

      const functionCalls = response.functionCalls || [];
      const rawContent = response.candidates?.[0]?.content || null;
      const usageMeta = response.usageMetadata || {};
      return {
        text: response.text || "",
        functionCalls,
        rawContent,
        usage: {
          promptTokens: usageMeta.promptTokenCount || 0,
          completionTokens: usageMeta.candidatesTokenCount || 0,
          totalTokens: usageMeta.totalTokenCount || 0,
        },
        model: modelName,
        provider: "gemini",
      };
    } catch (err) {
      lastError = err;
      const msg = String(err?.message || "");
      // If model not found (404), try next candidate model
      if (msg.includes("404") || msg.includes("not found")) {
        continue;
      }
      throw err;
    }
  }

  throw lastError || new Error("No available Gemini model succeeded");
};

module.exports = {
  getAIConfig,
  getGeminiClient,
  checkDailyUserQuota,
  generateModelResponse,
};
