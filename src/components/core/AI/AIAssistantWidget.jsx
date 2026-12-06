import { useCallback, useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import {
  FiMessageSquare,
  FiX,
  FiSend,
  FiMic,
  FiMicOff,
  FiVolume2,
  FiCheck,
  FiXCircle,
  FiRefreshCw,
  FiShoppingCart,
  FiExternalLink,
  FiPlay,
  FiPause,
  FiRotateCw,
  FiCheckCircle,
  FiAlertCircle,
  FiClock,
} from "react-icons/fi";
import { HiOutlineSparkles } from "react-icons/hi";
import { toast } from "react-hot-toast";

import { apiConnector } from "../../../services/apiconnector";
import { aiEndpoints } from "../../../services/apis";
import { addToCart } from "../../../slices/cartSlice";
import { setUser } from "../../../slices/profileSlice";
import { setStep } from "../../../slices/courseSlice";
import { logout } from "../../../services/operations/authAPI";
import { buyCourse } from "../../../services/operations/studentFeaturesAPI";

const STUDENT_PROMPTS = [
  "Find courses on React",
  "Create a MERN Stack roadmap in 60 days with ₹1000 budget",
  "Check my enrolled courses and progress",
  "Show my purchase history",
];

const INSTRUCTOR_PROMPTS = [
  "Show my dashboard analytics and verified revenue",
  "Create a beginner Cybersecurity course for ₹499 with 4 sections",
  "Open my profile settings",
  "Show all my courses",
];

const ALLOWED_NAV_PREFIXES = ["/dashboard/", "/courses/"];

export default function AIAssistantWidget() {
  const { user } = useSelector((state) => state.profile);
  const { token } = useSelector((state) => state.auth);
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const role = user?.accountType?.toLowerCase();
  const isInstructor = role === "instructor";
  const isStudent = role === "student";

  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [conversationId, setConversationId] = useState(null);
  const [pendingConfirmation, setPendingConfirmation] = useState(null);
  const [activePlan, setActivePlan] = useState(null);
  const [planBusy, setPlanBusy] = useState(false);

  // Voice state (Web Speech API)
  const [voiceLang, setVoiceLang] = useState("en-IN");
  const [isListening, setIsListening] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);
  const recognitionRef = useRef(null);
  const messagesEndRef = useRef(null);

  const dispatchFrontendActions = useCallback(
    (actions = []) => {
      for (const action of actions) {
        if (!action || !action.type) continue;
        if (action.type === "NAVIGATE" && typeof action.path === "string") {
          const isAllowed = ALLOWED_NAV_PREFIXES.some((p) =>
            action.path.startsWith(p)
          );
          if (isAllowed) {
            if (typeof action.step === "number") {
              dispatch(setStep(action.step));
            }
            navigate(action.path);
          }
        } else if (action.type === "NAVIGATE_BACK") {
          navigate(-1);
        } else if (action.type === "UPDATE_REDUX_USER" && action.user) {
          dispatch(setUser(action.user));
          localStorage.setItem("user", JSON.stringify(action.user));
        } else if (action.type === "LOGOUT") {
          dispatch(logout(navigate));
        }
      }
    },
    [dispatch, navigate]
  );

  useEffect(() => {
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    setSpeechSupported(Boolean(SpeechRecognition));
  }, []);

  // Recover active execution plan on mount
  useEffect(() => {
    if (!token || !isInstructor) return;
    apiConnector("GET", aiEndpoints.PLANS_API)
      .then((res) => {
        const latest = res?.data?.data?.[0];
        if (
          latest &&
          ["waiting_approval", "waiting_input", "paused", "failed", "running"].includes(
            latest.status
          )
        ) {
          setActivePlan(latest);
        }
      })
      .catch(() => {});
  }, [token, isInstructor]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading, activePlan]);

  if (!token || (!isStudent && !isInstructor)) {
    return null;
  }

  const assistantTitle = isInstructor
    ? "SkillBridge AI Teaching Agent"
    : "SkillBridge AI Learning Assistant";

  const suggestedPrompts = isInstructor ? INSTRUCTOR_PROMPTS : STUDENT_PROMPTS;

  const speakText = (text) => {
    if (!("speechSynthesis" in window) || !text) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(
      text.replace(/[*_`#]/g, "").slice(0, 400)
    );
    utterance.lang = voiceLang;
    window.speechSynthesis.speak(utterance);
  };

  const toggleVoiceInput = () => {
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      toast.error("Voice input is not supported in this browser.");
      return;
    }

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = voiceLang;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((r) => r[0].transcript)
        .join(" ");
      setInput(transcript);
    };

    recognition.onerror = () => {
      setIsListening(false);
      toast.error("Microphone permission denied or speech not recognized.");
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    recognition.start();
    setIsListening(true);
  };

  const handleSend = async (customText) => {
    const text = (customText ?? input).trim();
    if (!text || loading) return;

    setInput("");
    setMessages((prev) => [...prev, { role: "user", content: text }]);
    setLoading(true);

    try {
      const res = await apiConnector("POST", aiEndpoints.CHAT_API, {
        message: text,
        conversationId,
      });

      const data = res?.data;
      if (!data?.success) {
        throw new Error(data?.message || "AI request failed");
      }

      if (data.conversationId) setConversationId(data.conversationId);
      if (data.pendingConfirmation) setPendingConfirmation(data.pendingConfirmation);
      if (data.executionPlan) setActivePlan(data.executionPlan);

      if (Array.isArray(data.frontendActions) && data.frontendActions.length > 0) {
        dispatchFrontendActions(data.frontendActions);
      }

      if (Array.isArray(data.syncEvents) && data.syncEvents.length > 0) {
        window.dispatchEvent(
          new CustomEvent("skillbridge:sync", { detail: data.syncEvents })
        );
      }

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: data.reply,
          uiCards: data.uiCards || [],
          meta: data.meta,
        },
      ]);
    } catch (error) {
      const errMsg =
        error?.response?.data?.message ||
        error?.message ||
        "Could not reach AI Assistant.";
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: errMsg, isError: true },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handlePlanApprove = async () => {
    if (!activePlan || planBusy) return;
    setPlanBusy(true);
    try {
      const res = await apiConnector(
        "POST",
        `${aiEndpoints.PLANS_API}/${activePlan.planId}/approve`
      );
      const data = res?.data;
      if (data?.plan) setActivePlan(data.plan);
      if (data?.pendingConfirmation) setPendingConfirmation(data.pendingConfirmation);
      if (Array.isArray(data?.frontendActions)) {
        dispatchFrontendActions(data.frontendActions);
      }
      if (Array.isArray(data?.syncEvents) && data.syncEvents.length > 0) {
        window.dispatchEvent(
          new CustomEvent("skillbridge:sync", { detail: data.syncEvents })
        );
      }
      if (data?.plan?.status === "completed") {
        toast.success("Execution plan completed!");
      }
    } catch (error) {
      toast.error(error?.response?.data?.message || "Plan execution failed");
    } finally {
      setPlanBusy(false);
    }
  };

  const handlePlanControl = async (action) => {
    if (!activePlan || planBusy) return;
    setPlanBusy(true);
    try {
      const res = await apiConnector(
        "POST",
        `${aiEndpoints.PLANS_API}/${activePlan.planId}/action`,
        { action }
      );
      const data = res?.data;
      if (data?.plan) setActivePlan(data.plan);
      if (Array.isArray(data?.frontendActions)) {
        dispatchFrontendActions(data.frontendActions);
      }
      if (Array.isArray(data?.syncEvents) && data.syncEvents.length > 0) {
        window.dispatchEvent(
          new CustomEvent("skillbridge:sync", { detail: data.syncEvents })
        );
      }
    } catch {
      toast.error("Failed to update plan");
    } finally {
      setPlanBusy(false);
    }
  };

  const handleConfirm = async (approve) => {
    if (!pendingConfirmation) return;
    const target = pendingConfirmation;
    setPendingConfirmation(null);

    try {
      const res = await apiConnector("POST", aiEndpoints.CONFIRM_API, {
        confirmationId: target.confirmationId,
        approve,
      });
      const data = res?.data;

      if (!data?.success) {
        toast.error(data?.message || "Confirmation failed");
        return;
      }

      if (data.rejected) {
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: "Action cancelled." },
        ]);
        return;
      }

      if (data.frontendAction) {
        dispatchFrontendActions([data.frontendAction]);
      }

      if (data.checkoutReady && data.courseIds?.length) {
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: data.message },
        ]);
        buyCourse(token, data.courseIds, user, navigate, dispatch);
      } else {
        toast.success(data.message || "Action completed");
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: data.message || "Done." },
        ]);
        if (Array.isArray(data.syncEvents)) {
          window.dispatchEvent(
            new CustomEvent("skillbridge:sync", { detail: data.syncEvents })
          );
        }
      }
    } catch (error) {
      toast.error(error?.response?.data?.message || "Confirmation failed");
    }
  };

  const resetChat = () => {
    setConversationId(null);
    setMessages([]);
    setPendingConfirmation(null);
    setActivePlan(null);
  };

  return (
    <div className="fixed bottom-5 right-5 z-50">
      {/* Floating Button */}
      {!isOpen && (
        <button
          onClick={() => setIsOpen(true)}
          aria-label={assistantTitle}
          className="flex items-center gap-2 rounded-full bg-yellow-400 px-4 py-3 text-sm font-semibold text-gray-950 shadow-xl shadow-yellow-500/30 transition-all duration-200 hover:bg-yellow-300 hover:scale-105 active:scale-95"
        >
          <HiOutlineSparkles className="text-lg" />
          <span className="hidden sm:inline">
            {isInstructor ? "Teaching Agent" : "Learning AI"}
          </span>
          <FiMessageSquare className="sm:hidden text-lg" />
        </button>
      )}

      {/* Expandable Chat Panel */}
      {isOpen && (
        <div className="flex h-[580px] w-[94vw] max-w-md flex-col overflow-hidden rounded-2xl border border-gray-700 bg-gray-900 shadow-2xl shadow-black/60 animate-scaleUp">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-gray-800 bg-gray-950 px-4 py-3">
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-yellow-400/15 text-yellow-400">
                <HiOutlineSparkles size={18} />
              </div>
              <div className="min-w-0">
                <h3 className="truncate text-sm font-bold text-gray-100">
                  {assistantTitle}
                </h3>
                <p className="text-[11px] text-gray-400">
                  Agent Mode · {user?.accountType}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {speechSupported && (
                <select
                  aria-label="Voice Language"
                  value={voiceLang}
                  onChange={(e) => setVoiceLang(e.target.value)}
                  className="rounded-md border border-gray-700 bg-gray-800 px-1.5 py-1 text-[11px] text-gray-200 focus:outline-none"
                >
                  <option value="en-IN">EN</option>
                  <option value="hi-IN">HI</option>
                </select>
              )}
              <button
                onClick={resetChat}
                title="New Session"
                className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-800 hover:text-gray-200"
              >
                <FiRefreshCw size={15} />
              </button>
              <button
                onClick={() => setIsOpen(false)}
                aria-label="Close AI Assistant"
                className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-800 hover:text-gray-200"
              >
                <FiX size={18} />
              </button>
            </div>
          </div>

          {/* Messages & Plans */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {messages.length === 0 && !activePlan && (
              <div className="space-y-3">
                <p className="text-xs text-gray-400">
                  Try giving a direct command or multi-step instruction:
                </p>
                <div className="flex flex-col gap-2">
                  {suggestedPrompts.map((prompt, idx) => (
                    <button
                      key={idx}
                      onClick={() => handleSend(prompt)}
                      className="rounded-xl border border-gray-800 bg-gray-800/60 px-3 py-2 text-left text-xs text-gray-200 transition-colors hover:border-yellow-400/50 hover:text-yellow-400"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg, i) => (
              <div
                key={i}
                className={`flex flex-col ${
                  msg.role === "user" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                    msg.role === "user"
                      ? "bg-yellow-400 text-gray-950 font-medium"
                      : msg.isError
                      ? "bg-red-500/10 border border-red-500/30 text-red-300"
                      : "bg-gray-800 text-gray-100 border border-gray-700/60"
                  }`}
                >
                  {msg.role === "user" ? (
                    msg.content
                  ) : (
                    <div className="prose prose-invert prose-xs max-w-none space-y-1.5 [&_ul]:list-disc [&_ul]:pl-4 [&_ol]:list-decimal [&_ol]:pl-4 [&_strong]:text-yellow-300">
                      <ReactMarkdown>{msg.content || ""}</ReactMarkdown>
                    </div>
                  )}
                  {msg.role === "assistant" && !msg.isError && (
                    <button
                      onClick={() => speakText(msg.content)}
                      title="Read aloud"
                      className="mt-1 inline-flex items-center text-gray-400 hover:text-yellow-400"
                    >
                      <FiVolume2 size={12} />
                    </button>
                  )}
                </div>

                {/* Interactive Course Cards */}
                {msg.uiCards && msg.uiCards.length > 0 && (
                  <div className="mt-2 w-full space-y-2">
                    {msg.uiCards.slice(0, 4).map((card, cIdx) => (
                      <div
                        key={cIdx}
                        className="flex items-center justify-between gap-2 rounded-xl border border-gray-700 bg-gray-950/80 p-2.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-gray-100">
                            {card.courseName}
                          </p>
                          <p className="text-[11px] text-yellow-400">
                            {typeof card.price === "number"
                              ? `₹${card.price}`
                              : `${card.progressPercentage ?? 0}% complete`}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {isStudent && typeof card.price === "number" && (
                            <button
                              onClick={() =>
                                dispatch(
                                  addToCart({
                                    _id: card.courseId,
                                    courseName: card.courseName,
                                    price: card.price,
                                    thumbnail: card.thumbnail,
                                  })
                                )
                              }
                              title="Add to Cart"
                              className="rounded-lg bg-gray-800 p-1.5 text-gray-200 hover:text-yellow-400"
                            >
                              <FiShoppingCart size={13} />
                            </button>
                          )}
                          <button
                            onClick={() =>
                              navigate(card.resumeUrl || `/courses/${card.courseId}`)
                            }
                            title="Open"
                            className="rounded-lg bg-yellow-400/15 p-1.5 text-yellow-400 hover:bg-yellow-400/25"
                          >
                            <FiExternalLink size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {/* Structured Execution Plan Card */}
            {activePlan && (
              <div className="rounded-2xl border border-gray-700 bg-gray-950/90 p-3.5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-yellow-400">
                      {activePlan.title}
                    </p>
                    {activePlan.summary && (
                      <p className="text-[11px] text-gray-400 mt-0.5">
                        {activePlan.summary}
                      </p>
                    )}
                  </div>
                  <span className="rounded-full bg-gray-800 px-2 py-0.5 text-[10px] font-semibold uppercase text-gray-300">
                    {activePlan.status}
                  </span>
                </div>

                {/* Step Progress List */}
                <div className="space-y-1.5">
                  {(activePlan.steps || []).map((s) => (
                    <div
                      key={s.stepIndex}
                      className="flex items-start gap-2 rounded-lg bg-gray-900/80 px-2.5 py-1.5 text-[11px]"
                    >
                      {s.status === "completed" ? (
                        <FiCheckCircle className="mt-0.5 shrink-0 text-emerald-400" />
                      ) : s.status === "failed" ? (
                        <FiAlertCircle className="mt-0.5 shrink-0 text-red-400" />
                      ) : s.status === "running" ? (
                        <div className="mt-1 h-2.5 w-2.5 shrink-0 animate-spin rounded-full border-2 border-yellow-400 border-t-transparent" />
                      ) : (
                        <FiClock className="mt-0.5 shrink-0 text-gray-500" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-gray-200 font-medium">
                          {s.stepIndex + 1}. {s.title}
                        </p>
                        {s.error && (
                          <p className="text-red-400 text-[10px] mt-0.5">{s.error}</p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Plan Controls */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {activePlan.status === "waiting_approval" && (
                    <button
                      onClick={handlePlanApprove}
                      disabled={planBusy}
                      className="flex items-center gap-1 rounded-lg bg-yellow-400 px-3 py-1.5 text-xs font-semibold text-gray-950 hover:bg-yellow-300 disabled:opacity-50"
                    >
                      <FiPlay size={12} />
                      <span>{planBusy ? "Executing..." : "Approve & Execute"}</span>
                    </button>
                  )}

                  {activePlan.status === "running" && (
                    <button
                      onClick={() => handlePlanControl("pause")}
                      disabled={planBusy}
                      className="flex items-center gap-1 rounded-lg bg-gray-800 px-3 py-1.5 text-xs text-gray-200 hover:bg-gray-700"
                    >
                      <FiPause size={12} />
                      <span>Pause</span>
                    </button>
                  )}

                  {(activePlan.status === "paused" || activePlan.status === "waiting_input") && (
                    <button
                      onClick={() => handlePlanControl("resume")}
                      disabled={planBusy}
                      className="flex items-center gap-1 rounded-lg bg-yellow-400 px-3 py-1.5 text-xs font-semibold text-gray-950 hover:bg-yellow-300"
                    >
                      <FiPlay size={12} />
                      <span>Resume</span>
                    </button>
                  )}

                  {activePlan.status === "failed" && (
                    <button
                      onClick={() => handlePlanControl("retry")}
                      disabled={planBusy}
                      className="flex items-center gap-1 rounded-lg bg-amber-500/20 border border-amber-500/40 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/30"
                    >
                      <FiRotateCw size={12} />
                      <span>Retry Failed Step</span>
                    </button>
                  )}

                  {!["completed", "cancelled"].includes(activePlan.status) && (
                    <button
                      onClick={() => handlePlanControl("cancel")}
                      disabled={planBusy}
                      className="flex items-center gap-1 rounded-lg bg-gray-800 px-3 py-1.5 text-xs text-gray-300 hover:bg-gray-700"
                    >
                      <FiXCircle size={12} />
                      <span>Cancel</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {loading && (
              <div className="flex items-center gap-2 text-xs text-gray-400">
                <div className="h-3 w-3 animate-spin rounded-full border-2 border-yellow-400 border-t-transparent" />
                <span>Planning & executing...</span>
              </div>
            )}

            {/* Confirmation Dialog */}
            {pendingConfirmation && (
              <div className="rounded-xl border border-yellow-400/40 bg-yellow-400/10 p-3 space-y-2">
                <p className="text-xs font-semibold text-yellow-300">
                  Confirmation Required
                </p>
                <p className="text-xs text-gray-200">
                  {pendingConfirmation.summary}
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    onClick={() => handleConfirm(true)}
                    className="flex items-center gap-1 rounded-lg bg-yellow-400 px-3 py-1.5 text-xs font-semibold text-gray-950 hover:bg-yellow-300"
                  >
                    <FiCheck size={13} />
                    <span>Confirm</span>
                  </button>
                  <button
                    onClick={() => handleConfirm(false)}
                    className="flex items-center gap-1 rounded-lg bg-gray-800 px-3 py-1.5 text-xs font-medium text-gray-300 hover:bg-gray-700"
                  >
                    <FiXCircle size={13} />
                    <span>Cancel</span>
                  </button>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="flex items-center gap-2 border-t border-gray-800 bg-gray-950 p-3"
          >
            {speechSupported && (
              <button
                type="button"
                onClick={toggleVoiceInput}
                title={isListening ? "Stop recording" : "Voice input"}
                className={`rounded-xl p-2 transition-colors ${
                  isListening
                    ? "bg-red-500/20 text-red-400 animate-pulse"
                    : "bg-gray-800 text-gray-300 hover:text-yellow-400"
                }`}
              >
                {isListening ? <FiMicOff size={16} /> : <FiMic size={16} />}
              </button>
            )}

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                isListening ? "Listening..." : "Command SkillBridge AI..."
              }
              className="flex-1 rounded-xl border border-gray-700 bg-gray-800 px-3 py-2 text-xs text-gray-100 placeholder-gray-400 focus:border-yellow-400 focus:outline-none"
            />

            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Send message"
              className="rounded-xl bg-yellow-400 p-2 text-gray-950 transition-all hover:bg-yellow-300 disabled:opacity-40"
            >
              <FiSend size={16} />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
