import { ALLOWED_TONES } from "./policies.js";

const LIMITS = { customerName: 100, complaint: 2000 };

/**
 * Validates the request body. Returns { value } with trimmed fields, or { errors }.
 * Runs before any (paid) model call.
 */
export function validateSupportRequest(body) {
  const errors = [];
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { errors: ["Request body must be a JSON object."] };
  }

  const value = {};
  for (const field of ["customerName", "complaint", "tone"]) {
    const raw = body[field];
    if (typeof raw !== "string" || raw.trim() === "") {
      errors.push(`${field} is required and must be a non-empty string.`);
      continue;
    }
    value[field] = raw.trim();
    if (LIMITS[field] && value[field].length > LIMITS[field]) {
      errors.push(`${field} must be at most ${LIMITS[field]} characters.`);
    }
  }

  if (value.tone !== undefined) {
    value.tone = value.tone.toLowerCase();
    if (!ALLOWED_TONES.includes(value.tone)) {
      errors.push(`tone must be one of: ${ALLOWED_TONES.join(", ")}.`);
    }
  }

  return errors.length ? { errors } : { value };
}
