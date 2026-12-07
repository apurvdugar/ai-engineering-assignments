import { universityInformation } from "./data.js";

// Common variants mapped to canonical topics (singular/plural and close synonyms only).
const ALIASES = {
  attendance: ["attendance"],
  examination: ["examination", "examinations", "exam", "exams", "end-term", "end term", "end-term exam", "end-term examinations"],
  fees: ["fees", "fee", "semester fee", "semester fees", "fee payment", "tuition"],
  library: ["library", "library hours", "library timing", "library timings"],
  assignments: ["assignments", "assignment", "late submission", "late submissions", "submission"],
  scholarship: ["scholarship", "scholarships", "merit scholarship"],
};

const normalize = (s) => s.toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();

const aliasIndex = new Map();
for (const [topic, aliases] of Object.entries(ALIASES)) {
  for (const alias of aliases) aliasIndex.set(normalize(alias), topic);
}

export const availableTopics = () => universityInformation.map((entry) => entry.topic);

/**
 * Plain JavaScript lookup: case/space-insensitive match on the topic or a known alias.
 * Returns { found: true, topic, information } or { found: false, requestedTopic, availableTopics }.
 */
export function getUniversityInformation(topic) {
  const key = normalize(String(topic ?? ""));
  const canonical = aliasIndex.get(key) ?? key;
  const entry = universityInformation.find((e) => e.topic === canonical);
  if (entry) return { found: true, topic: entry.topic, information: entry.information };
  return {
    found: false,
    requestedTopic: topic,
    message: "No university information is recorded for this topic.",
    availableTopics: availableTopics(),
  };
}
