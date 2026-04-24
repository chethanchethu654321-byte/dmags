const STAGES = ["Applied", "Screening", "Interview", "Offer", "Hired", "Rejected"];

const ALLOWED = {
  Applied: ["Screening", "Rejected"],
  Screening: ["Interview", "Rejected", "Applied"],
  Interview: ["Offer", "Rejected", "Screening"],
  Offer: ["Hired", "Rejected", "Interview"],
  Hired: [],
  Rejected: ["Applied", "Screening"]
};

const isAllowedTransition = (fromStage, toStage) => {
  if (!STAGES.includes(fromStage) || !STAGES.includes(toStage)) return false;
  if (fromStage === toStage) return false;
  return (ALLOWED[fromStage] || []).includes(toStage);
};

module.exports = {
  STAGES,
  ALLOWED,
  isAllowedTransition
};
