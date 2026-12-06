import express from "express";
import { validateSupportRequest } from "./validation.js";
import { buildSupportPrompt } from "./prompt.js";

/**
 * Creates the Express app. The text generator is injected so tests can run
 * without calling the real model.
 */
export function createApp({ generateText }) {
  const app = express();
  app.use(express.json({ limit: "20kb" }));

  app.get("/health", (_req, res) => res.json({ status: "ok" }));

  app.post("/support/reply", async (req, res) => {
    const { value, errors } = validateSupportRequest(req.body);
    if (errors) return res.status(400).json({ error: "Invalid request", details: errors });

    try {
      const reply = await generateText(buildSupportPrompt(value));
      if (!reply) {
        return res.status(502).json({ error: "The AI service returned an empty response. Please try again." });
      }
      return res.status(200).json({ response: reply });
    } catch (err) {
      console.error("[support] model call failed:", err?.message ?? err);
      return res.status(502).json({ error: "The AI service is currently unavailable. Please try again later." });
    }
  });

  app.use((_req, res) => res.status(404).json({ error: "Not found" }));

  // Malformed JSON and other unexpected errors.
  app.use((err, _req, res, _next) => {
    if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Request body must be valid JSON." });
    if (err.type === "entity.too.large") return res.status(413).json({ error: "Request body is too large." });
    console.error("[support] unexpected error:", err);
    return res.status(500).json({ error: "Internal server error" });
  });

  return app;
}
