import dotenv from "dotenv";

dotenv.config({ quiet: true });

export const config = {
  port: Number(process.env.PORT) || 3006,
  geminiApiKey: process.env.GEMINI_API_KEY,
  geminiModel: process.env.GEMINI_MODEL,
  tavilyApiKey: process.env.TAVILY_API_KEY,
};

/** Fail fast (without printing secrets) if required configuration is missing. */
export function assertModelConfig() {
  const missing = ["GEMINI_API_KEY", "GEMINI_MODEL", "TAVILY_API_KEY"].filter((name) => !process.env[name]);
  if (missing.length) {
    throw new Error(`Missing environment variable(s): ${missing.join(", ")}. Copy .env.example to .env and fill them in.`);
  }
}
