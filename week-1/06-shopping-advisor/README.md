# Assignment 06 — AI Shopping Advisor and Market Comparison Agent

Express backend with one **LangChain agent** that combines **internal catalogue tools** (deterministic JavaScript business logic) with **Tavily web search** for external market comparisons.

## How it works

```
POST /shopping/chat ──► validate prompt (400)
                    ──► agent.invoke()  — the model chooses tools; no keyword routing
                          Store facts  ├─ search_product          { productName }
                                       ├─ filter_products         { category, maxPrice?, minRamGB? }
                                       ├─ check_stock             { productName }
                                       └─ calculate_bundle_price  { items[{productName, quantity}], budget? }   (bonus)
                          Market data  └─ tavily_search           { query }   — only for external comparisons / research
                    ──► trace: log every tool run; flag any cited URL that search did not return
                    ──► { response: <final AI text> }      (502 on agent error / empty answer)
```

| File | Purpose |
| --- | --- |
| `src/data.js` | Fictional catalogue (INR) |
| `src/catalog.js` | Business logic: name lookup (exact → unique partial → ambiguous / not found), filters (inclusive `maxPrice`, numeric RAM parsing, accessories have no RAM), stock check, bundle total |
| `src/tools.js` | Three required custom tools + bonus bundle tool (Zod schemas, logged executions) and `TavilySearch` |
| `src/agent.js` | `createAgent()` with all tools; prompt specifies the evidence source for each kind of claim, stock rules, currency, citation and like-for-like rules |
| `src/agentTrace.js` | Final-text extraction and tool-trace logging |
| `src/app.js` / `src/server.js` | Express route, unverified-link flagging, entry point |

### Business rules
- `maxPrice` is inclusive (INR 60,000 includes the Dell Inspiron at exactly 60,000).
- RAM is stored as `"16GB"`; it is parsed to a number for comparison. Products without RAM (accessories) never match a RAM filter.
- Filters return out-of-stock items with `inStock: false` so the agent can disclose them, but the prompt forbids recommending them as purchasable.
- Unknown or ambiguous names return a not-found / candidates result rather than a guess.
- Our catalogue has no model numbers/CPU/storage, so external comparisons must state that an exact like-for-like match isn't confirmed.

## Setup

```bash
cd week-1/06-shopping-advisor
npm install
cp .env.example .env      # add GEMINI_API_KEY and TAVILY_API_KEY
npm start                 # http://localhost:3006
```

| Variable | Description |
| --- | --- |
| `GEMINI_API_KEY` | Gemini API key |
| `GEMINI_MODEL` | Model identifier, e.g. `gemini-3.5-flash-lite` |
| `TAVILY_API_KEY` | Tavily API key |
| `PORT` | Optional, defaults to `3006` |

## API

### `POST /shopping/chat`

Request: `{ "prompt": "..." }` — required non-blank string (≤ 1000 chars).

```bash
curl -X POST http://localhost:3006/shopping/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"I am a software engineering student looking for a laptop within 60000 with at least 16GB RAM. What should I buy from your store?"}'
```

Response (200): `{ "response": "The ASUS Vivobook (INR 55,000, 16GB RAM) is in stock ... The Dell Inspiron also fits but is currently out of stock." }`

Errors: `400 { "error": "Invalid request", "details": [...] }`, `502 { "error": "..." }`.

### Terminal log (tool execution evidence)

```
[shopping] prompt: "Compare the ASUS Vivobook price in your store with online prices in India."
[tool] search_product input={"productName":"ASUS Vivobook"} -> {"found":true,"product":{"name":"ASUS Vivobook","price":55000,...}}
[shopping] tool=search_product args={"productName":"ASUS Vivobook"} executed=true
[shopping] tool=tavily_search args={"query":"ASUS Vivobook 16GB price India"} executed=true
[shopping]   -> 5 results: https://..., https://...
```

## Testing

- `npm test` — catalogue rules (inclusive budget, RAM parsing, stock, ambiguity), bundle maths, Zod rejections, the real `createAgent` loop coordinating an internal tool with (fake) web search, link flagging, 400/502. No API keys needed.
- `npm run smoke` — with the server running, sends [`test-requests.json`](test-requests.json). Check the terminal to confirm internal-only prompts make **no** `tavily_search` call.

| Prompt | Expected behaviour |
| --- | --- |
| Price of MacBook Air? | Internal lookup: INR 90,000 |
| Laptops ≤ INR 60,000? | Lenovo, ASUS, Dell; Dell disclosed as out of stock |
| Is Dell Inspiron available? | Out of stock |
| Available 16GB laptop within INR 60,000 | ASUS Vivobook |
| Compare ASUS Vivobook with online prices | Internal tool + Tavily; model-uncertainty disclosed; source links |
| Laptop and accessories within INR 60,000 | Multiple lookups + bundle total (e.g. Vivobook + mouse + keyboard = INR 60,000) |
| What is an operating system? | Direct answer, no tools |

**Bonus implemented:** `calculate_bundle_price` — validates selected products and quantities, computes the exact total, checks stock and an optional (inclusive) budget.

Screenshots of responses and terminal logs are in [`screenshots/`](screenshots/).
