const REQUIRED = { topic: 100, difficulty: 50, question: 1000, candidateAnswer: 5000 };
const OPTIONAL = { referenceAnswer: 5000 };

/**
 * Validates the request body. Returns { value } with trimmed fields, or { errors }.
 * Whitespace-only strings are rejected as empty.
 */
export function validateEvaluationRequest(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { errors: ["Request body must be a JSON object."] };
  }

  const errors = [];
  const value = {};

  for (const [field, max] of Object.entries(REQUIRED)) {
    const raw = body[field];
    if (typeof raw !== "string" || raw.trim() === "") {
      errors.push(`${field} is required and must be a non-empty string.`);
    } else if (raw.trim().length > max) {
      errors.push(`${field} must be at most ${max} characters.`);
    } else {
      value[field] = raw.trim();
    }
  }

  // Bonus: optional reference answer.
  for (const [field, max] of Object.entries(OPTIONAL)) {
    const raw = body[field];
    if (raw === undefined || raw === null) continue;
    if (typeof raw !== "string" || raw.trim() === "") {
      errors.push(`${field}, if provided, must be a non-empty string.`);
    } else if (raw.trim().length > max) {
      errors.push(`${field} must be at most ${max} characters.`);
    } else {
      value[field] = raw.trim();
    }
  }

  return errors.length ? { errors } : { value };
}
