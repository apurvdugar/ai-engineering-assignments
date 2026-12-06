import express from "express";
import { validateCareerRequest } from "./validation.js";
import { buildUserMessage, SEARCH_TOOL_NAME } from "./agent.js";
import { extractFinalText, collectToolRuns, logToolRuns } from "./agentTrace.js";

const URL_PATTERN = /https?:\/\/[^\s)\]>"']+/g;
const stripTrailing = (url) => url.replace(/[.,;:!?]+$/, "");

/** Summarises the outcome of all search calls from the agent's trace. */
export function analyseSearches(runs) {
  const searches = runs.filter((r) => r.name === SEARCH_TOOL_NAME && r.executed);
  const retrievedUrls = new Set();
  let failures = 0;
  for (const s of searches) {
    const results = s.result?.results;
    if (Array.isArray(results) && results.length) results.forEach((r) => r?.url && retrievedUrls.add(stripTrailing(r.url)));
    else failures++;
  }
  return { searchCount: searches.length, failures, retrievedUrls };
}

/**
 * Adds server-side disclosures the model cannot skip:
 *  - when no search returned any results, state that market claims are unverified;
 *  - when the answer cites URLs that never appeared in search results, flag them.
 */
export function addDisclosures(text, { searchCount, retrievedUrls }) {
  const notes = [];
  if (retrievedUrls.size === 0) {
    notes.push(
      searchCount === 0
        ? "Note: no live web search was performed for this request, so the market requirements above are not backed by current search evidence."
        : "Note: the live web search failed or returned no results, so the market requirements above are not backed by current search evidence.",
    );
  }
  const cited = [...new Set((text.match(URL_PATTERN) ?? []).map(stripTrailing))];
  const unverified = cited.filter((url) => !retrievedUrls.has(url));
  if (unverified.length) {
    notes.push(`Note: these links were not returned by the search tool and could not be verified:\n${unverified.join("\n")}`);
  }
  return notes.length ? `${text}\n\n${notes.join("\n\n")}` : text;
}

/** Creates the Express app around an injected agent (anything with async invoke()). */
export function createApp({ getAgent }) {
  const app = express();
  app.use(express.json({ limit: "20kb" }));

  app.get("/health", (_req, res) => res.json({ status: "ok" }));

  app.post("/career/analyze", async (req, res) => {
    const { value, errors } = validateCareerRequest(req.body);
    if (errors) return res.status(400).json({ error: "Invalid request", details: errors });

    try {
      console.log(`[career] analysing role="${value.targetRole}" location="${value.location}" weeks=${value.weeksAvailable}`);
      const result = await getAgent().invoke({ messages: [{ role: "user", content: buildUserMessage(value) }] });
      const messages = result?.messages ?? [];

      const runs = collectToolRuns(messages);
      logToolRuns("career", runs, (r) =>
        Array.isArray(r?.results) ? `${r.results.length} results: ${r.results.map((x) => x.url).join(", ")}` : `error: ${r?.error ?? JSON.stringify(r)}`,
      );

      const text = extractFinalText(messages);
      if (!text) {
        return res.status(502).json({ error: "The AI service returned an empty response. Please try again." });
      }
      return res.status(200).json({ response: addDisclosures(text, analyseSearches(runs)) });
    } catch (err) {
      console.error("[career] agent invocation failed:", err?.message ?? err);
      return res.status(502).json({ error: "The AI service is currently unavailable. Please try again later." });
    }
  });

  app.use((_req, res) => res.status(404).json({ error: "Not found" }));

  app.use((err, _req, res, _next) => {
    if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Request body must be valid JSON." });
    if (err.type === "entity.too.large") return res.status(413).json({ error: "Request body is too large." });
    console.error("[career] unexpected error:", err);
    return res.status(500).json({ error: "Internal server error" });
  });

  return app;
}
