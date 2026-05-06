/**
 * AI features: uses OpenAI when OPENAI_API_KEY is set, otherwise the local heuristic engine.
 * Never log the API key. Failures fall back to local parsing so deploys stay usable.
 */
const OpenAI = require("openai");
const aiEngine = require("./aiEngine");

const getModel = () => (process.env.OPENAI_MODEL || "gpt-4o-mini").trim();

const getClient = () => {
  const key = (process.env.OPENAI_API_KEY || "").trim();
  if (!key) return null;
  try {
    return new OpenAI({ apiKey: key });
  } catch {
    return null;
  }
};

const chatJson = async (system, userContent) => {
  const client = getClient();
  if (!client) return null;
  const completion = await client.chat.completions.create({
    model: getModel(),
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: system },
      { role: "user", content: userContent }
    ],
    max_tokens: 4096,
    temperature: 0.25
  });
  const text = completion.choices[0]?.message?.content;
  if (!text) return null;
  return JSON.parse(text);
};

const parseResume = async ({ rawText = "" }) => {
  const client = getClient();
  if (!client) {
    return aiEngine.parseResume({ rawText });
  }
  try {
    const clipped = String(rawText).slice(0, 48000);
    const data = await chatJson(
      "Extract structured candidate data from resume/CV plain text. Return ONLY valid JSON with keys: fullName (string), email (string), phone (string), skills (array of strings, max 30), summary (one short paragraph), parseNotes (optional string). Use empty strings where unknown.",
      `Resume text:\n\n${clipped}`
    );
    if (!data || typeof data !== "object") {
      return aiEngine.parseResume({ rawText });
    }
    return {
      fullName: String(data.fullName || "Unknown Candidate").trim() || "Unknown Candidate",
      email: String(data.email || "")
        .toLowerCase()
        .trim(),
      phone: String(data.phone || "").replace(/\s+/g, ""),
      skills: Array.isArray(data.skills) ? data.skills.map((s) => String(s).trim()).filter(Boolean).slice(0, 30) : [],
      summary: String(data.summary || "").trim(),
      parseNotes: data.parseNotes != null ? String(data.parseNotes) : "openai"
    };
  } catch (err) {
    console.error("OpenAI parseResume failed, using local fallback:", err.message);
    return aiEngine.parseResume({ rawText });
  }
};

const scoreCandidateAdvanced = async ({ candidate = {}, jd = "" }) => {
  const client = getClient();
  if (!client) {
    return aiEngine.scoreCandidateAdvanced({ candidate, jd });
  }
  try {
    const data = await chatJson(
      "You are an recruiting assistant. Score how well the candidate fits the job description. Return ONLY valid JSON: score (integer 0-100), rationale (object with: explanation string, strengths array of strings, gaps array of strings, matchedKeywords array of strings). Be concise.",
      `Job description:\n${String(jd).slice(0, 12000)}\n\nCandidate JSON:\n${JSON.stringify(
        {
          fullName: candidate.fullName,
          email: candidate.email,
          phone: candidate.phone,
          skills: candidate.skills,
          experienceYears: candidate.experienceYears,
          stage: candidate.stage
        },
        null,
        2
      )}`
    );
    if (!data || typeof data.score !== "number") {
      return aiEngine.scoreCandidateAdvanced({ candidate, jd });
    }
    const score = Math.max(0, Math.min(100, Math.round(data.score)));
    const rationale = data.rationale && typeof data.rationale === "object" ? data.rationale : {};
    return {
      score,
      rationale: {
        matchedKeywords: Array.isArray(rationale.matchedKeywords) ? rationale.matchedKeywords : [],
        explanation: String(rationale.explanation || ""),
        strengths: Array.isArray(rationale.strengths) ? rationale.strengths : [],
        gaps: Array.isArray(rationale.gaps) ? rationale.gaps : [],
        source: "openai"
      }
    };
  } catch (err) {
    console.error("OpenAI scoreCandidate failed, using local fallback:", err.message);
    return aiEngine.scoreCandidateAdvanced({ candidate, jd });
  }
};

const generateInterviewQuestions = async (body) => {
  const mode = body?.mode === "screening" ? "screening" : "interview";

  if (mode === "screening") {
    const client = getClient();
    if (!client) {
      return aiEngine.generateScreeningQuestions(body);
    }
    try {
      const data = await chatJson(
        "Return ONLY valid JSON: { items: [ { question: string, expectedAnswerPoints: string[] } ] }. 5-8 short phone-screen questions for recruiters; expectedAnswerPoints = 2-4 bullets each.",
        `Generate screening questions for this hiring context:\n${JSON.stringify(body || {}, null, 2).slice(0, 8000)}`
      );
      if (!data || !Array.isArray(data.items) || !data.items.length) {
        return aiEngine.generateScreeningQuestions(body);
      }
      const items = data.items
        .map((row) => ({
          question: String(row.question || "").trim(),
          expectedAnswerPoints: Array.isArray(row.expectedAnswerPoints)
            ? row.expectedAnswerPoints.map((p) => String(p).trim()).filter(Boolean).slice(0, 6)
            : []
        }))
        .filter((row) => row.question)
        .slice(0, 10);
      const questions = items.map((i) => i.question);
      return { screeningItems: items, questions };
    } catch (err) {
      console.error("OpenAI screening questions failed, using local fallback:", err.message);
      return aiEngine.generateScreeningQuestions(body);
    }
  }

  const client = getClient();
  if (!client) {
    return { questions: aiEngine.generateInterviewQuestions(body) };
  }
  try {
    const data = await chatJson(
      "Return ONLY valid JSON with key questions: array of 6-10 distinct interview question strings for a hiring interview. No numbering prefix.",
      `Generate interview questions for this context:\n${JSON.stringify(body || {}, null, 2).slice(0, 8000)}`
    );
    if (!data || !Array.isArray(data.questions) || !data.questions.length) {
      return { questions: aiEngine.generateInterviewQuestions(body) };
    }
    return { questions: data.questions.map((q) => String(q).trim()).filter(Boolean).slice(0, 12) };
  } catch (err) {
    console.error("OpenAI interview questions failed, using local fallback:", err.message);
    return { questions: aiEngine.generateInterviewQuestions(body) };
  }
};

const generateJD = async (body) => {
  const client = getClient();
  if (!client) {
    return aiEngine.generateJD(body);
  }
  try {
    const data = await chatJson(
      "Return ONLY valid JSON with key jd: a single string containing a professional job description (sections: Overview, Responsibilities, Requirements, Nice to have). Use plain text with newlines.",
      `Draft a job description from this input:\n${JSON.stringify(body || {}, null, 2).slice(0, 8000)}`
    );
    if (!data || typeof data.jd !== "string" || !data.jd.trim()) {
      return aiEngine.generateJD(body);
    }
    return data.jd.trim();
  } catch (err) {
    console.error("OpenAI JD generation failed, using local fallback:", err.message);
    return aiEngine.generateJD(body);
  }
};

module.exports = {
  parseResume,
  scoreCandidateAdvanced,
  generateInterviewQuestions,
  generateJD
};
