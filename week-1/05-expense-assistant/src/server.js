import { config, assertModelConfig } from "./config.js";
import { createApp } from "./app.js";
import { getLlm } from "./llm.js";
import { createExpenseAgent } from "./agent.js";
import { createExpenseTools } from "./tools.js";
import { createExpenseStore } from "./expenses.js";
import { expenses, monthlyBudget } from "./data.js";

assertModelConfig();

// In-memory store: add_expense changes are lost when the server restarts.
const store = createExpenseStore(expenses, monthlyBudget);
const { readTools, addExpense } = createExpenseTools(store);
const agent = createExpenseAgent({ model: getLlm(), tools: [...readTools, addExpense] });

const app = createApp({ getAgent: () => agent });
app.listen(config.port, () => {
  console.log(`Smart Expense Assistant listening on http://localhost:${config.port}`);
  console.log(`Using model: ${config.geminiModel}`);
});
