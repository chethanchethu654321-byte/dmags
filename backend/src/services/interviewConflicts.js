const overlaps = (startA, endA, startB, endB) => startA < endB && endA > startB;

const windowForInterview = (doc) => {
  const start = new Date(doc.scheduledAt).getTime();
  const duration = Number(doc.durationMinutes) || 60;
  const end = start + duration * 60 * 1000;
  return { start, end };
};

const hasOverlap = (candidates, startMs, endMs) =>
  candidates.some((other) => {
    const { start, end } = windowForInterview(other);
    return overlaps(startMs, endMs, start, end);
  });

module.exports = {
  windowForInterview,
  hasOverlap,
  overlaps
};
