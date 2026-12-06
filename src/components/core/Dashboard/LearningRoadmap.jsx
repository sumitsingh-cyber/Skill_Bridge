import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "react-hot-toast";
import { FiCompass, FiCheckCircle, FiClock, FiExternalLink } from "react-icons/fi";
import { apiConnector } from "../../../services/apiconnector";
import { learningEndpoints } from "../../../services/apis";

export default function LearningRoadmap() {
  const navigate = useNavigate();
  const [careers, setCareers] = useState([]);
  const [roadmap, setRoadmap] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  const [form, setForm] = useState({
    targetCareer: "MERN Stack Developer",
    knownSkills: "",
    budgetInr: 1000,
    dailyHours: 2,
    targetDays: 60,
  });

  const loadData = async () => {
    setLoading(true);
    try {
      const [careersRes, myRes] = await Promise.all([
        apiConnector("GET", learningEndpoints.CAREERS_API),
        apiConnector("GET", learningEndpoints.ROADMAP_API),
      ]);
      if (careersRes?.data?.data) setCareers(careersRes.data.data);
      if (myRes?.data?.data) {
        setRoadmap(myRes.data.data.roadmap);
        setProfile(myRes.data.data.profile);
      }
    } catch {
      toast.error("Failed to load roadmap data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const onSync = (e) => {
      if (e.detail?.includes("roadmap")) loadData();
    };
    window.addEventListener("skillbridge:sync", onSync);
    return () => window.removeEventListener("skillbridge:sync", onSync);
  }, []);

  const handleGenerate = async (e) => {
    e.preventDefault();
    setGenerating(true);
    try {
      const res = await apiConnector("POST", learningEndpoints.ROADMAP_API, form);
      if (res?.data?.success) {
        setRoadmap(res.data.data.roadmap);
        setProfile(res.data.data.profile);
        toast.success("Personalized roadmap generated!");
      }
    } catch {
      toast.error("Could not generate roadmap");
    } finally {
      setGenerating(false);
    }
  };

  if (loading) {
    return (
      <div className="grid min-h-60 place-items-center">
        <div className="spinner"></div>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-fadeIn">
      <div>
        <h1 className="text-3xl font-bold text-gray-100 flex items-center gap-2">
          <FiCompass className="text-yellow-400" />
          <span>Skill Gap & Career Roadmap</span>
        </h1>
        <p className="mt-1 text-sm text-gray-400">
          Deterministic prerequisite ordering and budget-aware course matching grounded in published SkillBridge courses.
        </p>
      </div>

      {/* Generator Form */}
      <form
        onSubmit={handleGenerate}
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 rounded-2xl border border-gray-800 bg-gray-900/70 p-5"
      >
        <div>
          <label className="text-xs font-medium text-gray-400">Target Career</label>
          <select
            value={form.targetCareer}
            onChange={(e) => setForm({ ...form, targetCareer: e.target.value })}
            className="mt-1 w-full rounded-xl border border-gray-700 bg-gray-800 p-2.5 text-sm text-gray-100"
          >
            {(careers.length ? careers : [{ name: "MERN Stack Developer" }]).map((c) => (
              <option key={c.name} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="text-xs font-medium text-gray-400">Known Skills (comma-separated)</label>
          <input
            type="text"
            placeholder="e.g. HTML, JavaScript"
            value={form.knownSkills}
            onChange={(e) => setForm({ ...form, knownSkills: e.target.value })}
            className="mt-1 w-full rounded-xl border border-gray-700 bg-gray-800 p-2.5 text-sm text-gray-100"
          />
        </div>

        <div>
          <label className="text-xs font-medium text-gray-400">Budget (₹ INR)</label>
          <input
            type="number"
            min={0}
            value={form.budgetInr}
            onChange={(e) => setForm({ ...form, budgetInr: Number(e.target.value) })}
            className="mt-1 w-full rounded-xl border border-gray-700 bg-gray-800 p-2.5 text-sm text-gray-100"
          />
        </div>

        <div>
          <label className="text-xs font-medium text-gray-400">Daily Hours / Days</label>
          <div className="mt-1 flex gap-2">
            <input
              type="number"
              min={0.5}
              step={0.5}
              max={16}
              value={form.dailyHours}
              onChange={(e) => setForm({ ...form, dailyHours: Number(e.target.value) })}
              className="w-1/2 rounded-xl border border-gray-700 bg-gray-800 p-2.5 text-sm text-gray-100"
            />
            <input
              type="number"
              min={7}
              max={365}
              value={form.targetDays}
              onChange={(e) => setForm({ ...form, targetDays: Number(e.target.value) })}
              className="w-1/2 rounded-xl border border-gray-700 bg-gray-800 p-2.5 text-sm text-gray-100"
            />
          </div>
        </div>

        <div className="flex items-end">
          <button
            type="submit"
            disabled={generating}
            className="w-full rounded-xl bg-yellow-400 py-2.5 text-sm font-semibold text-gray-950 hover:bg-yellow-300 transition-all active:scale-95 disabled:opacity-50"
          >
            {generating ? "Generating..." : "Build Roadmap"}
          </button>
        </div>
      </form>

      {/* Active Roadmap */}
      {roadmap && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="rounded-xl border border-gray-800 bg-gray-900 p-4">
              <p className="text-xs text-gray-400">Career Target</p>
              <p className="mt-1 text-base font-bold text-gray-100">{roadmap.targetCareer}</p>
            </div>
            <div className="rounded-xl border border-gray-800 bg-gray-900 p-4">
              <p className="text-xs text-gray-400">Missing Skills</p>
              <p className="mt-1 text-base font-bold text-yellow-400">{roadmap.missingSkills?.length || 0}</p>
            </div>
            <div className="rounded-xl border border-gray-800 bg-gray-900 p-4">
              <p className="text-xs text-gray-400">Estimated Hours</p>
              <p className="mt-1 text-base font-bold text-gray-100">{roadmap.totalEstimatedHours}h</p>
            </div>
            <div className="rounded-xl border border-gray-800 bg-gray-900 p-4">
              <p className="text-xs text-gray-400">Selected Courses Cost</p>
              <p className="mt-1 text-base font-bold text-emerald-400">₹{roadmap.totalSelectedCost}</p>
            </div>
          </div>

          <div className="space-y-3">
            <h2 className="text-xl font-semibold text-gray-100">Skill Dependency Milestones</h2>
            {(roadmap.milestones || []).map((m) => (
              <div
                key={m.order}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-gray-800 bg-gray-900/80 p-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    {m.status === "completed" ? (
                      <FiCheckCircle className="text-emerald-400" />
                    ) : (
                      <FiClock className="text-yellow-400" />
                    )}
                    <span className="font-semibold text-gray-100">
                      {m.order}. {m.skill}
                    </span>
                    <span className="text-xs text-gray-400">({m.estimatedHours}h)</span>
                  </div>
                  <p className="text-xs text-gray-400">{m.reason}</p>
                </div>

                {m.matchedCourses?.length > 0 && (
                  <button
                    onClick={() => navigate(`/courses/${m.matchedCourses[0].courseId}`)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-yellow-400/15 border border-yellow-400/30 px-3 py-1.5 text-xs font-semibold text-yellow-400 hover:bg-yellow-400/25 shrink-0"
                  >
                    <span>
                      {m.matchedCourses[0].courseName} (₹{m.matchedCourses[0].price})
                    </span>
                    <FiExternalLink size={12} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Adaptive Topic Mastery */}
      {profile?.topicMastery?.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-xl font-semibold text-gray-100">Adaptive Topic Mastery</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {profile.topicMastery.map((tm) => (
              <div
                key={tm.topic}
                className="rounded-xl border border-gray-800 bg-gray-900 p-4 space-y-1.5"
              >
                <div className="flex justify-between">
                  <span className="font-semibold text-gray-100">{tm.topic}</span>
                  <span className="text-sm font-bold text-yellow-400">{tm.masteryScore}%</span>
                </div>
                <p className="text-xs text-gray-400">{tm.recommendationReason}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
