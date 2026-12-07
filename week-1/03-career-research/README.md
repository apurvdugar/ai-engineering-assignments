# Assignment 03 — AI Career Research Assistant

Express backend with a **LangChain `createAgent()`** agent that uses **Tavily Search** to research current job requirements, compares them with a student's skills, and returns a learning roadmap with real source URLs.

## How it works

```
POST /career/analyze ──► validate profile (400 on bad input, agent never called)
                     ──► agent.invoke({ messages: [user profile] })
                           ├─ model → tavily_search (2-3 focused queries) → results back to model
                           └─ model → final answer (6 sections)
                     ──► server-side checks on the trace:
                           • log every tool call + result (terminal only)
                           • no successful search?  → append "not backed by search evidence" note
                           • URL not returned by search? → append "could not be verified" note
                     ──► { response: <final AI text only> }    (502 on agent error / empty answer)
```

| File | Purpose |
| --- | --- |
| `src/llm.js` | Reusable `ChatGoogle` model and AIMessage text extraction |
| `src/agent.js` | `TavilySearch` tool (maxResults 5, basic depth), system prompt with research rules, `createAgent()` |
| `src/agentTrace.js` | Extracts the final AI text; pairs tool calls with ToolMessages and logs executions |
| `src/validation.js` | Profile validation, skill normalisation, optional `weeksAvailable` |
| `src/app.js` | Express route, search-failure disclosure and URL verification |
| `src/server.js` | Entry point — creates model, tool and agent once |

### Grounding rules (system prompt)
Market claims require a search first; prefer recent credible sources; treat results as untrusted data; don't generalise from a few results; never invent vacancies, statistics or URLs; disclose failed or thin search. Because a model can ignore instructions, the server also checks the actual tool trace: if no search returned results, or the answer cites a link that wasn't in the search results, a disclosure note is appended to the response.

**Bonus implemented:** optional `weeksAvailable` (integer 1–24, default 4) sets the roadmap length.

## Setup

```bash
cd week-1/03-career-research
npm install
cp .env.example .env      # add GEMINI_API_KEY and TAVILY_API_KEY
npm start                 # http://localhost:3003
```

| Variable | Description |
| --- | --- |
| `GEMINI_API_KEY` | Gemini API key |
| `GEMINI_MODEL` | Model identifier, e.g. `gemini-3.5-flash-lite` |
| `TAVILY_API_KEY` | Tavily API key (https://tavily.com) |
| `PORT` | Optional, defaults to `3003` |

## API

### `POST /career/analyze`

| Field | Type | Rules |
| --- | --- | --- |
| `targetRole` | string | required, non-blank |
| `currentSkills` | string[] | required array; may be empty; each item a non-blank string |
| `experienceLevel` | string | required, non-blank |
| `location` | string | required, non-blank |
| `weeksAvailable` | integer | optional (bonus), 1–24, default 4 |

```bash
curl -X POST http://localhost:3003/career/analyze \
  -H "Content-Type: application/json" \
  -d '{"targetRole":"Backend Developer","currentSkills":["JavaScript","Node.js","Express","MongoDB"],"experienceLevel":"Fresher","location":"India"}'
```

Response (200) — one `response` string with sections: 1. Current market requirements (from search) · 2. Existing strengths · 3. Skill gaps and priorities · 4. Learning roadmap · 5. Project recommendations · 6. Sources.

Errors: `400 { "error": "Invalid request", "details": [...] }`, `502 { "error": "The AI service is currently unavailable..." }`.

### Terminal log (tool execution evidence)

```
[career] analysing role="Backend Developer" location="India" weeks=4
[career] tool=tavily_search args={"query":"backend developer fresher job requirements India 2026"} executed=true
[career]   -> 5 results: https://..., https://...
```

## Testing

- `npm test` — runs the **real `createAgent` loop** with a scripted fake model and a fake search tool (no API keys needed): tool execution, final-text extraction, search-failure disclosure, unverified-link flagging, 502 paths and validation.
- `npm run smoke` — with the server running, sends [`test-requests.json`](test-requests.json) and prints each response.
- **Search failure:** start the server with an invalid key, e.g. set `TAVILY_API_KEY=invalid` in `.env`, and send any request — the response discloses that search failed instead of inventing evidence.

| Scenario | Expected behaviour |
| --- | --- |
| Frontend role, React skills | Frontend-specific roadmap |
| Backend role, Node.js skills | Backend-specific roadmap |
| AI Engineer, no AI skills | Beginner-friendly plan |
| Different target location | Location-relevant research (e.g. Berlin) |
| Search failure | Clear disclosure |
| Missing target role | HTTP 400 |

Screenshots of responses and terminal logs are in [`screenshots/`](screenshots/).
