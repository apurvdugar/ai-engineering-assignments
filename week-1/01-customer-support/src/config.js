import dotenv from "dotenv";

dotenv.config({ quiet: true });

export const config = {
  port: Number(process.env.PORT) || 3001,
  geminiApiKey: process.env.GEMINI_API_KEY,
  geminiModel: process.env.GEMINI_MODEL,
};

/** Fail fast (without printing the secret) if required configuration is missing. */
export function assertModelConfig() {
  const missing = [];
  if (!config.geminiApiKey) missing.push("GEMINI_API_KEY");
  if (!config.geminiModel) missing.push("GEMINI_MODEL");
  if (missing.length) {
    throw new Error(`Missing environment variable(s): ${missing.join(", ")}. Copy .env.example to .env and fill them in.`);
  }
}
