import { GoogleGenAI } from "@google/genai";
import { config, assertModelConfig } from "./config.js";

let client;

/** One reusable GoogleGenAI client, created lazily on first use. */
function getClient() {
  if (!client) {
    assertModelConfig();
    client = new GoogleGenAI({ apiKey: config.geminiApiKey });
  }
  return client;
}

/** Sends a prompt to Gemini and returns only the generated text (may be empty). */
export async function generateText(prompt) {
  const response = await getClient().models.generateContent({
    model: config.geminiModel,
    contents: prompt,
    config: { temperature: 0.3 },
  });
  return (response.text ?? "").trim();
}
