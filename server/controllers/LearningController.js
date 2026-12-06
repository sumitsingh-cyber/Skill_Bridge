const SkillProfile = require("../models/SkillProfile");
const AssessmentAttempt = require("../models/AssessmentAttempt");
const LearningRoadmap = require("../models/LearningRoadmap");
const {
  CAREER_SKILL_GRAPHS,
  buildCareerRoadmap,
  evaluateMastery,
} = require("../ai/skillGraph");

exports.getCareerPaths = async (_req, res) => {
  return res.status(200).json({
    success: true,
    data: Object.entries(CAREER_SKILL_GRAPHS).map(([name, nodes]) => ({
      name,
      skills: nodes,
    })),
  });
};

exports.getMyRoadmapAndProfile = async (req, res) => {
  try {
    const [profile, roadmap, recentAttempts] = await Promise.all([
      SkillProfile.findOne({ userId: req.user.id }).lean(),
      LearningRoadmap.findOne({ userId: req.user.id }).sort({ updatedAt: -1 }).lean(),
      AssessmentAttempt.find({ userId: req.user.id })
        .sort({ createdAt: -1 })
        .limit(10)
        .lean(),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        profile: profile || null,
        roadmap: roadmap || null,
        recentAttempts,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to load learning roadmap",
    });
  }
};

exports.generateRoadmap = async (req, res) => {
  try {
    const {
      targetCareer = "MERN Stack Developer",
      knownSkills = [],
      budgetInr = 1000,
      dailyHours = 2,
      targetDays = 60,
    } = req.body;

    const roadmapData = await buildCareerRoadmap({
      targetCareer,
      knownSkills: Array.isArray(knownSkills)
        ? knownSkills
        : String(knownSkills)
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
      budgetInr,
      dailyHours,
      targetDays,
    });

    const profile = await SkillProfile.findOneAndUpdate(
      { userId: req.user.id },
      {
        userId: req.user.id,
        targetCareer: roadmapData.targetCareer,
        knownSkills: roadmapData.knownSkills,
        dailyStudyHours: roadmapData.dailyHours,
        budgetInr: roadmapData.budgetInr,
        lastActiveDate: new Date(),
      },
      { upsert: true, new: true }
    );

    const roadmap = await LearningRoadmap.create({
      userId: req.user.id,
      targetCareer: roadmapData.targetCareer,
      targetDays: roadmapData.targetDays,
      dailyHours: roadmapData.dailyHours,
      budgetInr: roadmapData.budgetInr,
      knownSkills: roadmapData.knownSkills,
      missingSkills: roadmapData.missingSkills,
      totalEstimatedHours: roadmapData.totalEstimatedHours,
      totalSelectedCost: roadmapData.totalSelectedCost,
      milestones: roadmapData.milestones,
      weeklyPlan: roadmapData.weeklyPlan,
    });

    return res.status(200).json({
      success: true,
      data: { profile, roadmap },
    });
  } catch (error) {
    console.error("generateRoadmap error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to generate learning roadmap",
    });
  }
};

exports.submitAssessment = async (req, res) => {
  try {
    const { courseId, topic, totalQuestions, correctAnswers, incorrectTopics = [] } = req.body;
    const total = Number(totalQuestions);
    const correct = Number(correctAnswers);

    if (!topic || Number.isNaN(total) || total < 1 || Number.isNaN(correct) || correct < 0 || correct > total) {
      return res.status(400).json({
        success: false,
        message: "Valid topic, totalQuestions, and correctAnswers are required",
      });
    }

    const scorePercentage = Math.round((correct / total) * 100);

    let profile = await SkillProfile.findOne({ userId: req.user.id });
    if (!profile) {
      profile = await SkillProfile.create({ userId: req.user.id, topicMastery: [] });
    }

    const existingTopic = profile.topicMastery.find(
      (t) => t.topic.toLowerCase() === String(topic).trim().toLowerCase()
    );
    const prevMistakes = existingTopic?.repeatedMistakes || 0;
    const mistakesIncrement = scorePercentage < 80 ? 1 : 0;
    const evalResult = evaluateMastery(scorePercentage, prevMistakes + mistakesIncrement);

    const nextRevisionAt = new Date(
      Date.now() + evalResult.nextRevisionDays * 24 * 60 * 60 * 1000
    );

    if (existingTopic) {
      existingTopic.attemptsCount += 1;
      existingTopic.correctCount += correct;
      existingTopic.totalQuestions += total;
      existingTopic.masteryScore = scorePercentage;
      existingTopic.repeatedMistakes = prevMistakes + mistakesIncrement;
      existingTopic.difficultyLevel = evalResult.difficultyLevel;
      existingTopic.recommendation = evalResult.recommendation;
      existingTopic.recommendationReason = evalResult.recommendationReason;
      existingTopic.nextRevisionAt = nextRevisionAt;
      existingTopic.lastPracticedAt = new Date();
    } else {
      profile.topicMastery.push({
        topic: String(topic).trim(),
        masteryScore: scorePercentage,
        attemptsCount: 1,
        correctCount: correct,
        totalQuestions: total,
        repeatedMistakes: mistakesIncrement,
        difficultyLevel: evalResult.difficultyLevel,
        recommendation: evalResult.recommendation,
        recommendationReason: evalResult.recommendationReason,
        nextRevisionAt,
        lastPracticedAt: new Date(),
      });
    }

    profile.lastActiveDate = new Date();
    await profile.save();

    const attempt = await AssessmentAttempt.create({
      userId: req.user.id,
      courseId: courseId || undefined,
      topic: String(topic).trim(),
      difficulty: evalResult.difficultyLevel,
      totalQuestions: total,
      correctAnswers: correct,
      scorePercentage,
      incorrectTopics,
      recommendation: evalResult.recommendationReason,
    });

    return res.status(200).json({
      success: true,
      data: {
        attempt,
        evaluation: evalResult,
        topicMastery: profile.topicMastery,
      },
    });
  } catch (error) {
    console.error("submitAssessment error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to record assessment",
    });
  }
};
