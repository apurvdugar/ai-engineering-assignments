import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.js";
import { createExpenseAgent } from "../src/agent.js";
import { createExpenseTools } from "../src/tools.js";
import { createExpenseStore } from "../src/expenses.js";
import { expenses, monthlyBudget } from "../src/data.js";
import { ScriptedChatModel } from "./scriptedModel.js";

const freshStore = () => createExpenseStore(expenses, monthlyBudget);

async function withServer(agent, fn) {
  const server = createApp({ getAgent: () => agent }).listen(0);
  const { port } = server.address();
  const post = async (body) => {
    const res = await fetch(`http://localhost:${port}/expenses/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return { status: res.status, json: await res.json() };
  };
  try { await fn(post); } finally { server.close(); }
}

test("business logic matches the reference table", () => {
  const store = freshStore();
  assert.equal(store.getTotalExpenses().totalSpent, 13500);
  const expected = { food: 2200, travel: 1800, shopping: 5500, entertainment: 2200, utilities: 1800 };
  for (const [category, amount] of Object.entries(expected)) {
    assert.equal(store.getCategoryExpenses(category).totalSpent, amount, category);
  }
  assert.equal(store.getCategoryExpenses("  FOOD ").totalSpent, 2200);
  const breakdown = store.getExpenseBreakdown();
  assert.deepEqual(breakdown.highestCategories, ["shopping"]);
  assert.equal(breakdown.breakdown.reduce((s, b) => s + b.amount, 0), 13500);
  const status = store.getBudgetStatus();
  assert.equal(status.remaining, 6500);
  assert.equal(status.monthlyBudget, 20000);
});

test("proposed purchase: INR 8,000 exceeds budget by INR 1,500", () => {
  const p = freshStore().getBudgetStatus(8000).proposedPurchase;
  assert.deepEqual(p, { amount: 8000, withinBudget: false, remainingAfterPurchase: -1500, exceedsBudgetBy: 1500 });
  assert.equal(freshStore().getBudgetStatus(6500).proposedPurchase.withinBudget, true);
});

test("unknown category returns not-found; empty data and over-budget handled", () => {
  const r = freshStore().getCategoryExpenses("rent");
  assert.equal(r.found, false);
  assert.ok(r.recordedCategories.includes("food"));
  const empty = createExpenseStore([], 1000);
  assert.equal(empty.getTotalExpenses().totalSpent, 0);
  assert.deepEqual(empty.getExpenseBreakdown().breakdown, []);
  const over = createExpenseStore([{ id: 1, category: "food", amount: 1500 }], 1000).getBudgetStatus();
  assert.equal(over.overBudget, true);
  assert.equal(over.remaining, -500);
});

test("read-only functions do not mutate the starter data", () => {
  const snapshot = JSON.stringify(expenses);
  const store = freshStore();
  store.getExpenseBreakdown();
  store.getBudgetStatus(100);
  store.addExpense("food", 100);
  assert.equal(JSON.stringify(expenses), snapshot);
});

test("tools: Zod rejects invalid arguments", async () => {
  const { readTools, addExpense } = createExpenseTools(freshStore());
  const [, category, , budget] = readTools;
  await assert.rejects(() => category.invoke({ category: 5 }));
  await assert.rejects(() => budget.invoke({ proposedAmount: -10 }));
  await assert.rejects(() => budget.invoke({ proposedAmount: Infinity }));
  await assert.rejects(() => addExpense.invoke({ category: "food", amount: 0 }));
  assert.equal(JSON.parse(await budget.invoke({ proposedAmount: 8000 })).proposedPurchase.exceedsBudgetBy, 1500);
});

test("agent runs multiple tools for a combined question", async () => {
  const { readTools } = createExpenseTools(freshStore());
  const model = new ScriptedChatModel([
    { toolCalls: [{ name: "get_expense_breakdown", args: {} }, { name: "get_budget_status", args: {} }] },
    (messages) => {
      const out = messages.filter((m) => m._getType() === "tool").map((m) => JSON.parse(m.content));
      assert.deepEqual(out[0].highestCategories, ["shopping"]);
      assert.equal(out[1].remaining, 6500);
      return "Shopping is highest at INR 5,500. INR 6,500 remains.";
    },
  ]);
  await withServer(createExpenseAgent({ model, tools: readTools }), async (post) => {
    const { status, json } = await post({ prompt: "Where am I spending the most and how much budget is left?" });
    assert.equal(status, 200);
    assert.deepEqual(json, { response: "Shopping is highest at INR 5,500. INR 6,500 remains." });
  });
});

test("bonus: add_expense is blocked without authorization and works with it", async () => {
  const store = freshStore();
  const { readTools, addExpense } = createExpenseTools(store);
  const script = () => [
    { toolCalls: [{ name: "add_expense", args: { category: "food", amount: 500 } }] },
    (messages) => messages.filter((m) => m._getType() === "tool").at(-1).content,
  ];

  const denied = createExpenseAgent({ model: new ScriptedChatModel(script()), tools: [...readTools, addExpense] });
  await withServer(denied, async (post) => {
    const { json } = await post({ prompt: "Add a food expense of 500" });
    assert.match(json.response, /"added":false/);
  });
  assert.equal(store.getTotalExpenses().totalSpent, 13500);

  const allowed = createExpenseAgent({ model: new ScriptedChatModel(script()), tools: [...readTools, addExpense] });
  await withServer(allowed, async (post) => {
    const { json } = await post({ prompt: "Add a food expense of 500", authorizeChanges: true });
    assert.match(json.response, /"added":true/);
  });
  assert.equal(store.getTotalExpenses().totalSpent, 14000);
});

test("400 for invalid requests, 502 for agent failures", async () => {
  let invoked = 0;
  await withServer({ invoke: async () => { invoked++; throw new Error("x"); } }, async (post) => {
    for (const body of [{}, { prompt: "" }, { prompt: " " }, { prompt: 1 }, { prompt: "hi", authorizeChanges: "yes" }]) {
      assert.equal((await post(body)).status, 400);
    }
    assert.equal(invoked, 0);
    assert.equal((await post({ prompt: "hi" })).status, 502);
  });
});
