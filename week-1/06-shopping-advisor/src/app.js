import express from "express";
import { extractFinalText, collectToolRuns, logToolRuns } from "./agentTrace.js";
import { SEARCH_TOOL_NAME } from "./tools.js";

const MAX_PROMPT_LENGTH = 1000;
const URL_PATTERN = /https?:\/\/[^\s)\]>"']+/g;
const stripTrailing = (url) => url.replace(/[.,;:!?]+$/, "");

export function validatePrompt(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { errors: ["Request body must be a JSON object."] };
  const { prompt } = body;
  if (typeof prompt !== "string" || prompt.trim() === "") return { errors: ["prompt is required and must be a non-empty string."] };
  if (prompt.trim().length > MAX_PROMPT_LENGTH) return { errors: [`prompt must be at most ${MAX_PROMPT_LENGTH} characters.`] };
  return { value: { prompt: prompt.trim() } };
}

/** URLs actually returned by executed web searches. */
export function retrievedUrls(runs) {
  const urls = new Set();
  for (const r of runs) {
    if (r.name !== SEARCH_TOOL_NAME || !r.executed) continue;
    for (const item of r.result?.results ?? []) if (item?.url) urls.add(stripTrailing(item.url));
  }
  return urls;
}

/** Our catalogue has no URLs, so any cited link must come from search; flag ones that did not. */
export function flagUnverifiedLinks(text, urls) {
  const cited = [...new Set((text.match(URL_PATTERN) ?? []).map(stripTrailing))];
  const unverified = cited.filter((u) => !urls.has(u));
  if (!unverified.length) return text;
  console.warn(`[shopping] answer cited ${unverified.length} link(s) not returned by search`);
  return `${text}\n\nNote: these links were not returned by the search tool and could not be verified:\n${unverified.join("\n")}`;
}

const summarize = (result, run) =>
  run.name === SEARCH_TOOL_NAME
    ? Array.isArray(result?.results)
      ? `${result.results.length} results: ${result.results.map((x) => x.url).join(", ")}`
      : `error: ${result?.error ?? JSON.stringify(result)}`
    : JSON.stringify(result)?.slice(0, 200);

/** Express app around an injected agent (anything with async invoke()). */
export function createApp({ getAgent }) {
  const app = express();
  app.use(express.json({ limit: "10kb" }));

  app.get("/health", (_req, res) => res.json({ status: "ok" }));

  app.post("/shopping/chat", async (req, res) => {
    const { value, errors } = validatePrompt(req.body);
    if (errors) return res.status(400).json({ error: "Invalid request", details: errors });

    try {
      console.log(`[shopping] prompt: ${JSON.stringify(value.prompt)}`);
      const result = await getAgent().invoke({ messages: [{ role: "user", content: value.prompt }] });
      const messages = result?.messages ?? [];
      const runs = collectToolRuns(messages);
      logToolRuns("shopping", runs, summarize);

      const text = extractFinalText(messages);
      if (!text) return res.status(502).json({ error: "The AI service returned an empty response. Please try again." });
      return res.status(200).json({ response: flagUnverifiedLinks(text, retrievedUrls(runs)) });
    } catch (err) {
      console.error("[shopping] agent invocation failed:", err?.message ?? err);
      return res.status(502).json({ error: "The AI service is currently unavailable. Please try again later." });
    }
  });

  app.use((_req, res) => res.status(404).json({ error: "Not found" }));

  app.use((err, _req, res, _next) => {
    if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Request body must be valid JSON." });
    if (err.type === "entity.too.large") return res.status(413).json({ error: "Request body is too large." });
    console.error("[shopping] unexpected error:", err);
    return res.status(500).json({ error: "Internal server error" });
  });

  return app;
}
