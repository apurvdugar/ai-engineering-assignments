import express from "express";
import { extractFinalText, collectToolRuns, logToolRuns } from "./agentTrace.js";

const MAX_PROMPT_LENGTH = 1000;

export function validatePrompt(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { errors: ["Request body must be a JSON object."] };
  const { prompt } = body;
  if (typeof prompt !== "string" || prompt.trim() === "") return { errors: ["prompt is required and must be a non-empty string."] };
  if (prompt.trim().length > MAX_PROMPT_LENGTH) return { errors: [`prompt must be at most ${MAX_PROMPT_LENGTH} characters.`] };
  return { value: { prompt: prompt.trim() } };
}

/** Express app around an injected agent (anything with async invoke()). */
export function createApp({ getAgent, route = "/helpdesk/chat", label = "helpdesk" }) {
  const app = express();
  app.use(express.json({ limit: "10kb" }));

  app.get("/health", (_req, res) => res.json({ status: "ok" }));

  app.post(route, async (req, res) => {
    const { value, errors } = validatePrompt(req.body);
    if (errors) return res.status(400).json({ error: "Invalid request", details: errors });

    try {
      console.log(`[${label}] prompt: ${JSON.stringify(value.prompt)}`);
      const result = await getAgent().invoke({ messages: [{ role: "user", content: value.prompt }] });
      const messages = result?.messages ?? [];
      logToolRuns(label, collectToolRuns(messages));

      const text = extractFinalText(messages);
      if (!text) return res.status(502).json({ error: "The AI service returned an empty response. Please try again." });
      return res.status(200).json({ response: text });
    } catch (err) {
      console.error(`[${label}] agent invocation failed:`, err?.message ?? err);
      return res.status(502).json({ error: "The AI service is currently unavailable. Please try again later." });
    }
  });

  app.use((_req, res) => res.status(404).json({ error: "Not found" }));

  app.use((err, _req, res, _next) => {
    if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Request body must be valid JSON." });
    if (err.type === "entity.too.large") return res.status(413).json({ error: "Request body is too large." });
    console.error(`[${label}] unexpected error:`, err);
    return res.status(500).json({ error: "Internal server error" });
  });

  return app;
}
