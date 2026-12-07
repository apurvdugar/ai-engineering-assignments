import { ChatGoogle } from "@langchain/google";
import { config, assertModelConfig } from "./config.js";

let llm;

/** One reusable LangChain chat model, created lazily on first use. */
export function getLlm() {
  if (!llm) {
    assertModelConfig();
    llm = new ChatGoogle({
      model: config.geminiModel,
      apiKey: config.geminiApiKey,
      temperature: 0.2, // lower variation for grading; not a guarantee of identical scores
    });
  }
  return llm;
}

/** Extracts plain text from an AIMessage whose content may be a string or content blocks. */
export function extractText(message) {
  const content = message?.content;
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) {
    return content
      .filter((block) => typeof block === "string" || block?.type === "text")
      .map((block) => (typeof block === "string" ? block : block.text))
      .join("")
      .trim();
  }
  return "";
}
