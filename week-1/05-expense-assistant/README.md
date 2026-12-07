# Assignment 05 — AI Smart Expense Assistant

Express backend with a **multi-tool LangChain agent** that answers natural-language spending questions. All calculations are deterministic JavaScript; the model only selects tools and explains results.

## How it works

```
POST /expenses/chat ──► validate (400)
                    ──► agent.invoke(messages, { context: { authorizeChanges } })
                          ├─ get_total_expenses      {}                     → total, count
                          ├─ get_category_expenses   { category }           → category total | found=false
                          ├─ get_expense_breakdown   {}                     → per-category totals (sorted), highest
                          ├─ get_budget_status       { proposedAmount? }    → budget, spent, remaining, (+ purchase check)
                          └─ add_expense (bonus)     { category, amount }   → only if authorizeChanges === true
                    ──► { response: <final AI text> }     (502 on agent error / empty answer)
```

| File | Purpose |
| --- | --- |
| `src/data.js` | Starter expenses and INR 20,000 monthly budget |
| `src/expenses.js` | Pure business logic (`filter` / `reduce`); read functions never mutate data |
| `src/tools.js` | Four independent `tool()` wrappers with Zod schemas + bonus `add_expense`; every execution is logged |
| `src/agent.js` | `createAgent()` with rules: numbers only from tools, no model arithmetic, grounded advice |
| `src/app.js` / `src/server.js` | Express route and entry point |

**Proposed purchases:** `get_budget_status` accepts an optional `proposedAmount` and returns `withinBudget`, `remainingAfterPurchase` and `exceedsBudgetBy`, so "Can I spend another INR 8,000?" is answered with JavaScript arithmetic (exceeds by INR 1,500), not model arithmetic.

**Bonus — `add_expense`:** validates a positive finite amount (Zod). Authorization is enforced **in application code**: the HTTP request must include `"authorizeChanges": true`, which the server passes as agent runtime context; the model cannot set it. Without it the tool refuses and nothing changes. Added expenses live in memory only and reset when the server restarts.

### Reference values

| Category | Amount (INR) |
| --- | ---: |
| Food | 2,200 |
| Travel | 1,800 |
| Shopping | 5,500 |
| Entertainment | 2,200 |
| Utilities | 1,800 |
| **Total** | **13,500** |
| **Remaining budget** | **6,500** |

## Setup

```bash
cd week-1/05-expense-assistant
npm install
cp .env.example .env      # add GEMINI_API_KEY
npm start                 # http://localhost:3005
```

| Variable | Description |
| --- | --- |
| `GEMINI_API_KEY` | Gemini API key |
| `GEMINI_MODEL` | Model identifier, e.g. `gemini-3.5-flash-lite` |
| `PORT` | Optional, defaults to `3005` |

## API

### `POST /expenses/chat`

| Field | Type | Rules |
| --- | --- | --- |
| `prompt` | string | required, non-blank, ≤ 1000 chars |
| `authorizeChanges` | boolean | optional (bonus); must be `true` for `add_expense` to modify data |

```bash
curl -X POST http://localhost:3005/expenses/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"Where am I spending the most money and how much budget is left?"}'
```

Response (200): `{ "response": "Shopping is your highest spending category at INR 5,500. You have spent INR 13,500 of your INR 20,000 budget, leaving INR 6,500. ..." }`

Errors: `400 { "error": "Invalid request", "details": [...] }`, `502 { "error": "..." }`.

### Terminal log (tool execution evidence)

```
[expenses] prompt: "Can I spend another INR 8,000?" authorizeChanges=false
[tool] get_budget_status input={"proposedAmount":8000} -> {"currency":"INR","monthlyBudget":20000,"totalSpent":13500,"remaining":6500,...,"proposedPurchase":{"amount":8000,"withinBudget":false,"remainingAfterPurchase":-1500,"exceedsBudgetBy":1500}}
[expenses] tool=get_budget_status args={"proposedAmount":8000} executed=true
```

## Testing

- `npm test` — reference totals, proposed-purchase math, unknown/empty/over-budget cases, no mutation of starter data, Zod rejections, the real `createAgent` loop with multiple tool calls, and the add-expense authorization check. No API key needed.
- `npm run smoke` — with the server running, sends [`test-requests.json`](test-requests.json).

| Prompt | Expected result |
| --- | --- |
| How much have I spent? | INR 13,500 |
| How much did I spend on food? | INR 2,200 |
| Which category is highest? | Shopping |
| How much budget remains? | INR 6,500 |
| Can I spend another INR 8,000? | Exceeds budget by INR 1,500 |
| How can I reduce expenses? | Suggestions grounded in breakdown |
| How much did I spend on rent? | No recorded category |

Screenshots of responses and terminal logs are in [`screenshots/`](screenshots/).
