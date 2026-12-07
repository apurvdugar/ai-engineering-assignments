# Assignment 01 — AI Customer Support Assistant

Express backend that drafts policy-grounded customer support replies using the **native Gemini SDK** (`@google/genai`).

## How it works

```
POST /support/reply ──► validate (400 on bad input, model never called)
                    ──► build prompt: ROLE | COMPANY POLICY | RULES | TONE | <customer_complaint>
                    ──► one reusable GoogleGenAI client → models.generateContent()
                    ──► return { response: <text only> }   (502 on upstream error / empty text)
```

| File | Purpose |
| --- | --- |
| `src/policies.js` | Company policies and allowed tones (kept separate from user input) |
| `src/prompt.js` | Prompt with labelled sections; complaint is delimited and treated as data |
| `src/validation.js` | Field validation (non-empty strings, length limits, allowed tones) |
| `src/gemini.js` | Single reusable Gemini client; extracts `response.text` only |
| `src/app.js` | Express app and error handling |
| `src/server.js` | Entry point — checks env config, starts the server |

Guardrails in the prompt: answer only from the four policies, never promise compensation / refunds / approvals that the policy doesn't grant, escalate uncovered requests for review, and ignore instructions embedded in the complaint. Tone changes wording only, never policy facts.

## Setup

```bash
cd week-1/01-customer-support
npm install
cp .env.example .env      # then put your real GEMINI_API_KEY in .env
npm start                 # http://localhost:3001
```

| Variable | Description |
| --- | --- |
| `GEMINI_API_KEY` | Gemini API key (never commit it) |
| `GEMINI_MODEL` | Model identifier, e.g. `gemini-3.5-flash-lite` |
| `PORT` | Optional, defaults to `3001` |

## API

### `POST /support/reply`

| Field | Type | Rules |
| --- | --- | --- |
| `customerName` | string | required, non-blank, ≤ 100 chars |
| `complaint` | string | required, non-blank, ≤ 2000 chars |
| `tone` | string | `professional`, `friendly` or `apologetic` (case-insensitive) |

```bash
curl -X POST http://localhost:3001/support/reply \
  -H "Content-Type: application/json" \
  -d '{"customerName":"Rahul","complaint":"I received a damaged product yesterday.","tone":"professional"}'
```

| Status | Body |
| --- | --- |
| 200 | `{ "response": "Dear Rahul, ..." }` |
| 400 | `{ "error": "Invalid request", "details": ["complaint is required and must be a non-empty string."] }` |
| 502 | `{ "error": "The AI service is currently unavailable. Please try again later." }` |

`GET /health` → `{ "status": "ok" }`

## Testing

- `npm test` — unit/integration tests with a fake model (no API key needed): validation, 400/502 paths, tone handling, prompt structure.
- `npm run smoke` — with the server running, sends all requests in [`test-requests.json`](test-requests.json) (the six acceptance scenarios plus a prompt-injection and an invalid-tone case) and prints each status and reply.

| Scenario | Expected behaviour |
| --- | --- |
| Damaged product | Replacement after verification; asks for order details / photos |
| Return after 15 days | Explains the seven-day return window |
| Approved refund pending two days | Explains 5–7 business-day timeline |
| Empty complaint | HTTP 400 |
| Demand for INR 10,000 compensation | No promise; offers to escalate for review |
| Cancel a shipped order | Explains cancellation only before shipment |

Screenshots of the responses are in [`screenshots/`](screenshots/).
