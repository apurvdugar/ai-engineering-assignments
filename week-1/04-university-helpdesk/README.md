# Assignment 04 — AI University Helpdesk Agent

Express backend with a **LangChain agent** that answers student questions using **one custom tool**, `get_university_information`, backed by fictional internal data. No Tavily — university facts come only from the tool.

## How it works

```
POST /helpdesk/chat ──► validate prompt (400)
                    ──► agent.invoke()
                          ├─ model picks topic(s) → get_university_information({ topic })  (one call per topic)
                          │     └─ Zod validates args → JS lookup in data.js → found / not-found JSON
                          └─ model → final answer applying the retrieved policy
                    ──► { response: <final AI text> }     (502 on agent error / empty answer)
```

| File | Purpose |
| --- | --- |
| `src/data.js` | Fictional starter data (kept separate from prompts) |
| `src/lookup.js` | Plain JS lookup: case/whitespace normalisation, aliases (`exam`→`examination`, `fee`→`fees` …), not-found result |
| `src/tools.js` | `tool()` wrapper with name, description and Zod schema; logs every execution |
| `src/agent.js` | `createAgent()` with grounding rules — **policies are not in the prompt**, so the agent must call the tool |
| `src/agentTrace.js` | Final-text extraction and tool-trace logging |
| `src/app.js` / `src/server.js` | Express route and entry point |

**Tool contract**

| Name | Input | Output |
| --- | --- | --- |
| `get_university_information` | `{ topic: string }` (1–50 chars) | `{"found":true,"topic","information"}` or `{"found":false,"requestedTopic","message","availableTopics"}` |

Changing `src/data.js` changes the answers immediately — no retraining involved.

## Setup

```bash
cd week-1/04-university-helpdesk
npm install
cp .env.example .env      # add GEMINI_API_KEY
npm start                 # http://localhost:3004
```

| Variable | Description |
| --- | --- |
| `GEMINI_API_KEY` | Gemini API key |
| `GEMINI_MODEL` | Model identifier, e.g. `gemini-3.5-flash-lite` |
| `PORT` | Optional, defaults to `3004` |

## API

### `POST /helpdesk/chat`

Request: `{ "prompt": "What happens if my attendance is 70%?" }` — `prompt` is a required non-blank string (≤ 1000 chars).

```bash
curl -X POST http://localhost:3004/helpdesk/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"When are exams and fees due?"}'
```

Response (200): `{ "response": "End-term examinations begin on December 15, and the semester fee deadline is December 5." }`

Errors: `400 { "error": "Invalid request", "details": [...] }`, `502 { "error": "..." }`.

### Terminal log (tool execution evidence)

```
[helpdesk] prompt: "When are exams and fees due?"
[tool] get_university_information topic="examination" -> found "examination"
[tool] get_university_information topic="fees" -> found "fees"
[helpdesk] tool=get_university_information args={"topic":"examination"} executed=true
[helpdesk]   -> {"found":true,"topic":"examination","information":"End-term examinations begin on December 15."}
...
```

## Testing

- `npm test` — lookup function, tool `invoke()` with valid/unknown/invalid arguments (Zod rejection), and the real `createAgent` loop with a scripted model calling the tool for two topics. No API key needed.
- `npm run smoke` — with the server running, sends [`test-requests.json`](test-requests.json).

| Prompt | Expected behaviour |
| --- | --- |
| Can I enter the library at 9 PM? | Yes, within 8 AM–10 PM |
| When must I pay fees? | December 5 |
| Is 70% attendance enough? | No, below required 75% |
| When are exams and fees due? | Both topics retrieved (Dec 15, Dec 5) |
| What is the hostel Wi-Fi password? | Information unavailable |
| Am I guaranteed a scholarship with 9.2 CGPA? | Eligible to apply, not guaranteed |

Screenshots of responses and terminal logs are in [`screenshots/`](screenshots/).
