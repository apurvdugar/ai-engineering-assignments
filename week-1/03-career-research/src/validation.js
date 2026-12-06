const STRING_FIELDS = { targetRole: 100, experienceLevel: 50, location: 100 };
const MAX_SKILLS = 50;
const MAX_SKILL_LENGTH = 60;
export const DEFAULT_WEEKS = 4;
const MAX_WEEKS = 24;

/** Validates the student profile. Returns { value } (trimmed, normalised) or { errors }. */
export function validateCareerRequest(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { errors: ["Request body must be a JSON object."] };
  }

  const errors = [];
  const value = {};

  for (const [field, max] of Object.entries(STRING_FIELDS)) {
    const raw = body[field];
    if (typeof raw !== "string" || raw.trim() === "") {
      errors.push(`${field} is required and must be a non-empty string.`);
    } else if (raw.trim().length > max) {
      errors.push(`${field} must be at most ${max} characters.`);
    } else {
      value[field] = raw.trim();
    }
  }

  const skills = body.currentSkills;
  if (!Array.isArray(skills)) {
    errors.push("currentSkills is required and must be an array of strings (it may be empty).");
  } else if (skills.length > MAX_SKILLS) {
    errors.push(`currentSkills may contain at most ${MAX_SKILLS} items.`);
  } else if (!skills.every((s) => typeof s === "string" && s.trim() !== "" && s.trim().length <= MAX_SKILL_LENGTH)) {
    errors.push(`Every item in currentSkills must be a non-empty string of at most ${MAX_SKILL_LENGTH} characters.`);
  } else {
    // Trim and de-duplicate case-insensitively, keeping the first spelling.
    const seen = new Set();
    value.currentSkills = skills.map((s) => s.trim()).filter((s) => !seen.has(s.toLowerCase()) && seen.add(s.toLowerCase()));
  }

  // Bonus: optional weeksAvailable.
  if (body.weeksAvailable === undefined || body.weeksAvailable === null) {
    value.weeksAvailable = DEFAULT_WEEKS;
  } else if (!Number.isInteger(body.weeksAvailable) || body.weeksAvailable < 1 || body.weeksAvailable > MAX_WEEKS) {
    errors.push(`weeksAvailable, if provided, must be an integer between 1 and ${MAX_WEEKS}.`);
  } else {
    value.weeksAvailable = body.weeksAvailable;
  }

  return errors.length ? { errors } : { value };
}
