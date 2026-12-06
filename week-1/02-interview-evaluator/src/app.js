import express from "express";
import { validateEvaluationRequest } from "./validation.js";
import { buildEvaluationMessages } from "./prompt.js";
import { extractText } from "./llm.js";

/**
 * Creates the Express app. The chat model is injected (anything with an async invoke())
 * so tests can run without calling the real model.
 */
export function createApp({ getLlm }) {
  const app = express();
  app.use(express.json({ limit: "50kb" }));

  app.get("/health", (_req, res) => res.json({ status: "ok" }));

  app.post("/interview/evaluate", async (req, res) => {
    const { value, errors } = validateEvaluationRequest(req.body);
    if (errors) return res.status(400).json({ error: "Invalid request", details: errors });

    try {
      const aiMessage = await getLlm().invoke(buildEvaluationMessages(value));
      const text = extractText(aiMessage);
      if (!text) {
        return res.status(502).json({ error: "The AI service returned an empty response. Please try again." });
      }
      return res.status(200).json({ response: text });
    } catch (err) {
      console.error("[interview] model call failed:", err?.message ?? err);
      return res.status(502).json({ error: "The AI service is currently unavailable. Please try again later." });
    }
  });

  app.use((_req, res) => res.status(404).json({ error: "Not found" }));

  app.use((err, _req, res, _next) => {
    if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Request body must be valid JSON." });
    if (err.type === "entity.too.large") return res.status(413).json({ error: "Request body is too large." });
    console.error("[interview] unexpected error:", err);
    return res.status(500).json({ error: "Internal server error" });
  });

  return app;
}
