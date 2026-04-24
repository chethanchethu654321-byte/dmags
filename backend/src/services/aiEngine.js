const RESUME_HEADER = /^(resume|cv|curriculum vitae|curriculum|profile)\b/i;

const extractKeywords = (text = "") =>
  String(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length > 2);

const parseResume = ({ rawText = "" }) => {
  const lines = String(rawText).split("\n").map((line) => line.trim()).filter(Boolean);
  let nameLine = lines[0] || "";
  if (lines.length > 1 && RESUME_HEADER.test(nameLine)) {
    nameLine = lines[1] || nameLine;
  }
  const emailMatch = rawText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-z]{2,}/i);
  const phoneMatch = rawText.match(/(\+?\d[\d\s-]{8,}\d)/);
  const skills = Array.from(new Set(extractKeywords(rawText))).slice(0, 30);
  return {
    fullName: nameLine || "Unknown Candidate",
    email: emailMatch ? emailMatch[0].toLowerCase() : "",
    phone: phoneMatch ? phoneMatch[0].replace(/\s+/g, "") : "",
    skills,
    summary: lines.slice(0, 6).join(" "),
    parseNotes: RESUME_HEADER.test(lines[0] || "") ? "Skipped document title line for name detection" : undefined
  };
};

const scoreCandidateAdvanced = ({ candidate = {}, jd = "" }) => {
  const jdKeywords = new Set(extractKeywords(jd));
  const candidateSkills = new Set((candidate.skills || []).map((s) => String(s).toLowerCase()));
  const matchedKeywords = [...candidateSkills].filter((skill) => jdKeywords.has(skill));
  const keywordScore = jdKeywords.size ? Math.min((matchedKeywords.length / jdKeywords.size) * 60, 60) : 30;
  const experienceScore = Math.min(Number(candidate.experienceYears || 0) * 6, 30);
  const profileScore = candidate.email && candidate.phone ? 10 : 5;
  const score = Math.round(Math.min(keywordScore + experienceScore + profileScore, 100));
  return {
    score,
    rationale: {
      matchedKeywords,
      jdKeywordCount: jdKeywords.size,
      keywordScore: Math.round(keywordScore * 10) / 10,
      experienceScore: Math.round(experienceScore * 10) / 10,
      profileScore,
      explanation:
        jdKeywords.size === 0
          ? "No JD keywords extracted; neutral keyword contribution applied."
          : `Matched ${matchedKeywords.length} candidate skill(s) against ${jdKeywords.size} JD keyword(s).`
    }
  };
};

const generateInterviewQuestions = ({ role = "", skills = [] }) => {
  const roleName = role || "this role";
  const skillQuestions = (skills || []).slice(0, 5).map((skill) => `How have you applied ${skill} in a production setting?`);
  return [
    `What attracted you to ${roleName}?`,
    ...skillQuestions,
    "Describe a complex problem you solved recently and your approach.",
    "How do you prioritize when timelines are tight?",
    "What metrics would you track to measure success in this role?"
  ];
};

const generateJD = ({ title = "", department = "", responsibilities = [], mustHaveSkills = [] }) => {
  const resp = responsibilities.length
    ? responsibilities
    : ["Own end-to-end delivery for assigned initiatives", "Collaborate with cross-functional stakeholders"];
  const skills = mustHaveSkills.length ? mustHaveSkills : ["Strong communication", "Problem solving", "Execution focus"];
  const lines = [
    `Job Title: ${title || "Role"}`,
    `Department: ${department || "General"}`,
    "",
    "Responsibilities:",
    ...resp.map((r) => `  - ${r}`),
    "",
    "Must-have skills:",
    ...skills.map((s) => `  - ${s}`)
  ];
  return lines.join("\n");
};

module.exports = {
  parseResume,
  scoreCandidateAdvanced,
  generateInterviewQuestions,
  generateJD
};
