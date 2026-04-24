const calculateCandidateScore = ({ skills = [], experienceYears = 0 }) => {
  const normalizedSkills = Array.isArray(skills) ? skills.filter(Boolean).length : 0;
  const skillScore = Math.min(normalizedSkills * 8, 60);
  const experienceScore = Math.min(Number(experienceYears || 0) * 8, 40);
  return Math.min(skillScore + experienceScore, 100);
};

module.exports = {
  calculateCandidateScore
};
