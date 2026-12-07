import express from "express";
import { extractFinalText, collectToolRuns, logToolRuns } from "./agentTrace.js";

const MAX_PROMPT_LENGTH = 1000;

export function validateRequest(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { errors: ["Request body must be a JSON object."] };
  const errors = [];
  const { prompt, authorizeChanges } = body;
  if (typeof prompt !== "string" || prompt.trim() === "") errors.push("prompt is required and must be a non-empty string.");
  else if (prompt.trim().length > MAX_PROMPT_LENGTH) errors.push(`prompt must be at most ${MAX_PROMPT_LENGTH} characters.`);
  if (authorizeChanges !== undefined && typeof authorizeChanges !== "boolean") errors.push("authorizeChanges, if provided, must be a boolean.");
  return errors.length ? { errors } : { value: { prompt: prompt.trim(), authorizeChanges: authorizeChanges === true } };
}

/** Express app around an injected agent (anything with async invoke()). */
export function createApp({ getAgent }) {
  const app = express();
  app.use(express.json({ limit: "10kb" }));

  app.get("/health", (_req, res) => res.json({ status: "ok" }));

  app.post("/expenses/chat", async (req, res) => {
    const { value, errors } = validateRequest(req.body);
    if (errors) return res.status(400).json({ error: "Invalid request", details: errors });

    try {
      console.log(`[expenses] prompt: ${JSON.stringify(value.prompt)} authorizeChanges=${value.authorizeChanges}`);
      const result = await getAgent().invoke(
        { messages: [{ role: "user", content: value.prompt }] },
        { context: { authorizeChanges: value.authorizeChanges } }, // read by add_expense, never set by the model
      );
      const messages = result?.messages ?? [];
      logToolRuns("expenses", collectToolRuns(messages));

      const text = extractFinalText(messages);
      if (!text) return res.status(502).json({ error: "The AI service returned an empty response. Please try again." });
      return res.status(200).json({ response: text });
    } catch (err) {
      console.error("[expenses] agent invocation failed:", err?.message ?? err);
      return res.status(502).json({ error: "The AI service is currently unavailable. Please try again later." });
    }
  });

  app.use((_req, res) => res.status(404).json({ error: "Not found" }));

  app.use((err, _req, res, _next) => {
    if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Request body must be valid JSON." });
    if (err.type === "entity.too.large") return res.status(413).json({ error: "Request body is too large." });
    console.error("[expenses] unexpected error:", err);
    return res.status(500).json({ error: "Internal server error" });
  });

  return app;
}
