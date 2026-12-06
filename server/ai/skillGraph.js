const Course = require("../models/Course");

/**
 * Configurable Skill Dependency Graph for target career paths.
 * Edges represent prerequisite relationships: skill -> prerequisites[].
 */
const CAREER_SKILL_GRAPHS = {
  "MERN Stack Developer": [
    { skill: "HTML & CSS", prerequisites: [], hours: 16, keywords: ["html", "css", "web design", "responsive"] },
    { skill: "JavaScript Fundamentals", prerequisites: ["HTML & CSS"], hours: 28, keywords: ["javascript", "js", "es6", "dom"] },
    { skill: "React", prerequisites: ["JavaScript Fundamentals"], hours: 30, keywords: ["react", "redux", "frontend", "hooks"] },
    { skill: "Node.js", prerequisites: ["JavaScript Fundamentals"], hours: 20, keywords: ["node", "nodejs", "backend"] },
    { skill: "Express", prerequisites: ["Node.js"], hours: 16, keywords: ["express", "rest", "api"] },
    { skill: "MongoDB", prerequisites: ["Express"], hours: 18, keywords: ["mongodb", "mongoose", "database", "nosql"] },
    { skill: "Authentication & Security", prerequisites: ["Express", "MongoDB"], hours: 12, keywords: ["auth", "jwt", "security", "oauth"] },
    { skill: "Full-Stack Projects", prerequisites: ["React", "Authentication & Security"], hours: 30, keywords: ["mern", "full stack", "fullstack", "project"] },
  ],
  "Frontend Developer": [
    { skill: "HTML & CSS", prerequisites: [], hours: 18, keywords: ["html", "css", "tailwind"] },
    { skill: "JavaScript Fundamentals", prerequisites: ["HTML & CSS"], hours: 30, keywords: ["javascript", "js", "es6"] },
    { skill: "TypeScript", prerequisites: ["JavaScript Fundamentals"], hours: 16, keywords: ["typescript", "ts"] },
    { skill: "React", prerequisites: ["JavaScript Fundamentals"], hours: 32, keywords: ["react", "redux", "next"] },
    { skill: "Frontend Performance & Testing", prerequisites: ["React"], hours: 16, keywords: ["testing", "vite", "performance"] },
  ],
  "Backend Developer": [
    { skill: "JavaScript or Python", prerequisites: [], hours: 24, keywords: ["javascript", "python", "node", "java"] },
    { skill: "REST APIs & Express", prerequisites: ["JavaScript or Python"], hours: 22, keywords: ["express", "api", "rest", "backend"] },
    { skill: "Databases (SQL & MongoDB)", prerequisites: ["REST APIs & Express"], hours: 24, keywords: ["sql", "mongodb", "database"] },
    { skill: "Authentication & Security", prerequisites: ["Databases (SQL & MongoDB)"], hours: 14, keywords: ["auth", "jwt", "security"] },
    { skill: "System Design & Deployment", prerequisites: ["Authentication & Security"], hours: 20, keywords: ["system design", "docker", "devops"] },
  ],
  "Full-Stack Developer": [
    { skill: "HTML & CSS", prerequisites: [], hours: 16, keywords: ["html", "css"] },
    { skill: "JavaScript Fundamentals", prerequisites: ["HTML & CSS"], hours: 28, keywords: ["javascript", "js"] },
    { skill: "React", prerequisites: ["JavaScript Fundamentals"], hours: 28, keywords: ["react", "frontend"] },
    { skill: "Backend & APIs", prerequisites: ["JavaScript Fundamentals"], hours: 24, keywords: ["node", "express", "backend"] },
    { skill: "Databases", prerequisites: ["Backend & APIs"], hours: 20, keywords: ["mongodb", "sql", "database"] },
    { skill: "Deployment & CI/CD", prerequisites: ["React", "Databases"], hours: 14, keywords: ["docker", "devops", "cloud"] },
  ],
  "AI Software Engineer": [
    { skill: "Python Programming", prerequisites: [], hours: 24, keywords: ["python"] },
    { skill: "Data Structures & Algorithms", prerequisites: ["Python Programming"], hours: 30, keywords: ["dsa", "algorithms", "data structures"] },
    { skill: "Machine Learning Foundations", prerequisites: ["Python Programming"], hours: 32, keywords: ["machine learning", "ml", "ai"] },
    { skill: "LLMs & Prompt Engineering", prerequisites: ["Python Programming"], hours: 20, keywords: ["llm", "ai", "gemini", "generative"] },
    { skill: "RAG & Vector Search", prerequisites: ["LLMs & Prompt Engineering"], hours: 22, keywords: ["rag", "langchain", "embeddings", "vector"] },
  ],
  "Data Analyst": [
    { skill: "Excel & Statistics", prerequisites: [], hours: 18, keywords: ["excel", "statistics", "math"] },
    { skill: "SQL", prerequisites: ["Excel & Statistics"], hours: 22, keywords: ["sql", "database"] },
    { skill: "Python for Data Analysis", prerequisites: ["SQL"], hours: 26, keywords: ["python", "pandas", "data"] },
    { skill: "Data Visualization", prerequisites: ["Python for Data Analysis"], hours: 18, keywords: ["visualization", "power bi", "tableau", "chart"] },
  ],
  "DevOps Engineer": [
    { skill: "Linux & Networking", prerequisites: [], hours: 22, keywords: ["linux", "bash", "networking"] },
    { skill: "Git & CI/CD", prerequisites: ["Linux & Networking"], hours: 16, keywords: ["git", "github", "ci/cd", "devops"] },
    { skill: "Docker & Containers", prerequisites: ["Git & CI/CD"], hours: 22, keywords: ["docker", "kubernetes", "containers"] },
    { skill: "Cloud Infrastructure", prerequisites: ["Docker & Containers"], hours: 26, keywords: ["aws", "cloud", "terraform"] },
  ],
  "Software Development Engineer": [
    { skill: "Programming Language (C++/Java/Python)", prerequisites: [], hours: 28, keywords: ["c++", "java", "python"] },
    { skill: "Data Structures & Algorithms", prerequisites: ["Programming Language (C++/Java/Python)"], hours: 45, keywords: ["dsa", "algorithms", "coding"] },
    { skill: "Databases & OS", prerequisites: ["Programming Language (C++/Java/Python)"], hours: 24, keywords: ["sql", "os", "dbms", "database"] },
    { skill: "System Design", prerequisites: ["Data Structures & Algorithms", "Databases & OS"], hours: 24, keywords: ["system design", "architecture"] },
  ],
};

const MASTERY_THRESHOLDS = {
  FOUNDATIONAL_MAX: 49,
  PRACTICE_MAX: 79,
};

/**
 * Deterministic adaptive mastery evaluator.
 */
const evaluateMastery = (scorePercentage, previousMistakes = 0) => {
  const score = Math.max(0, Math.min(100, Number(scorePercentage) || 0));

  if (score <= MASTERY_THRESHOLDS.FOUNDATIONAL_MAX) {
    return {
      recommendation: "foundational_revision",
      difficultyLevel: "Beginner",
      recommendationReason: `Score ${score}% is below 50%. Foundational concept revision is recommended before advancing.`,
      nextRevisionDays: 1,
    };
  }

  if (score <= MASTERY_THRESHOLDS.PRACTICE_MAX) {
    return {
      recommendation: "additional_practice",
      difficultyLevel: previousMistakes >= 2 ? "Beginner" : "Intermediate",
      recommendationReason: `Score ${score}% is between 50% and 79%. Additional targeted practice will solidify mastery.`,
      nextRevisionDays: 3,
    };
  }

  return {
    recommendation: "next_topic",
    difficultyLevel: "Advanced",
    recommendationReason: `Score ${score}% is 80% or above. Ready to progress to the next dependent topic.`,
    nextRevisionDays: 7,
  };
};

const normalizeCareerName = (input = "") => {
  const lower = String(input).trim().toLowerCase();
  const keys = Object.keys(CAREER_SKILL_GRAPHS);
  const exact = keys.find((k) => k.toLowerCase() === lower);
  if (exact) return exact;
  const partial = keys.find((k) => k.toLowerCase().includes(lower) || lower.includes(k.toLowerCase().split(" ")[0]));
  return partial || "MERN Stack Developer";
};

const isSkillKnown = (node, knownSkills = []) => {
  const normalizedKnown = knownSkills.map((s) => String(s).trim().toLowerCase());
  const skillLower = node.skill.toLowerCase();
  return normalizedKnown.some(
    (k) =>
      k === skillLower ||
      skillLower.includes(k) ||
      node.keywords.some((kw) => k.includes(kw))
  );
};

/**
 * Deterministic skill-gap + budget-aware + time-aware roadmap builder
 * grounded strictly in actual Published courses in MongoDB.
 */
const buildCareerRoadmap = async ({
  targetCareer = "MERN Stack Developer",
  knownSkills = [],
  budgetInr = 1000,
  dailyHours = 2,
  targetDays = 60,
}) => {
  const resolvedCareer = normalizeCareerName(targetCareer);
  const graph = CAREER_SKILL_GRAPHS[resolvedCareer];

  const publishedCourses = await Course.find({
    status: "Published",
    courseContent: { $exists: true, $not: { $size: 0 } },
  })
    .select("courseName courseDescription price thumbnail tag category studentsEnrolled")
    .populate("category", "name")
    .lean();

  const missingSkills = [];
  const milestones = [];
  let remainingBudget = Math.max(0, Number(budgetInr) || 0);
  let totalEstimatedHours = 0;
  let totalSelectedCost = 0;
  const usedCourseIds = new Set();

  graph.forEach((node, idx) => {
    const known = isSkillKnown(node, knownSkills);
    if (!known) {
      missingSkills.push(node.skill);
      totalEstimatedHours += node.hours;
    }

    // Match real courses by keyword overlap in name, description, tags, or category
    const matching = publishedCourses
      .filter((c) => {
        const text = `${c.courseName} ${c.courseDescription} ${(c.tag || []).join(" ")} ${c.category?.name || ""}`.toLowerCase();
        return node.keywords.some((kw) => text.includes(kw));
      })
      .sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0));

    const affordableMatches = [];
    for (const c of matching) {
      const price = Number(c.price) || 0;
      if (!usedCourseIds.has(String(c._id)) && price <= remainingBudget) {
        affordableMatches.push({
          courseId: c._id,
          courseName: c.courseName,
          price,
          thumbnail: c.thumbnail,
        });
        usedCourseIds.add(String(c._id));
        remainingBudget -= price;
        totalSelectedCost += price;
        break; // pick best budget-fitting course per milestone
      }
    }

    milestones.push({
      order: idx + 1,
      skill: node.skill,
      prerequisites: node.prerequisites,
      estimatedHours: known ? 0 : node.hours,
      status: known ? "completed" : "recommended",
      matchedCourses: affordableMatches,
      reason: known
        ? "Marked as existing skill; can skip or quickly review."
        : affordableMatches.length > 0
        ? `Missing prerequisite/core skill; matched "${affordableMatches[0].courseName}" (₹${affordableMatches[0].price}) within budget.`
        : "Missing skill; no published course matched within remaining budget.",
    });
  });

  // Build weekly study schedule
  const safeDailyHours = Math.max(0.5, Number(dailyHours) || 2);
  const hoursPerWeek = safeDailyHours * 7;
  const maxWeeks = Math.max(1, Math.ceil((Number(targetDays) || 60) / 7));
  const weeklyPlan = [];

  const pendingMilestones = milestones.filter((m) => m.status !== "completed");
  let currentWeek = 1;
  let weekHoursLeft = hoursPerWeek;
  let currentWeekItems = [];

  for (const m of pendingMilestones) {
    let hrs = m.estimatedHours;
    while (hrs > 0 && currentWeek <= maxWeeks) {
      const alloc = Math.min(hrs, weekHoursLeft);
      currentWeekItems.push({
        skill: m.skill,
        hours: alloc,
        course: m.matchedCourses[0]?.courseName || null,
      });
      hrs -= alloc;
      weekHoursLeft -= alloc;
      if (weekHoursLeft <= 0) {
        weeklyPlan.push({
          week: currentWeek,
          totalHours: hoursPerWeek,
          topics: currentWeekItems,
        });
        currentWeek += 1;
        weekHoursLeft = hoursPerWeek;
        currentWeekItems = [];
      }
    }
  }
  if (currentWeekItems.length > 0 && currentWeek <= maxWeeks) {
    weeklyPlan.push({
      week: currentWeek,
      totalHours: Math.round((hoursPerWeek - weekHoursLeft) * 10) / 10,
      topics: currentWeekItems,
    });
  }

  return {
    targetCareer: resolvedCareer,
    availableCareers: Object.keys(CAREER_SKILL_GRAPHS),
    knownSkills,
    missingSkills,
    totalEstimatedHours,
    totalSelectedCost,
    budgetInr: Number(budgetInr) || 0,
    dailyHours: safeDailyHours,
    targetDays: Number(targetDays) || 60,
    milestones,
    weeklyPlan,
  };
};

module.exports = {
  CAREER_SKILL_GRAPHS,
  MASTERY_THRESHOLDS,
  evaluateMastery,
  buildCareerRoadmap,
  normalizeCareerName,
};
