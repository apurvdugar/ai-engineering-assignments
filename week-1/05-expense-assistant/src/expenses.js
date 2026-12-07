import { CURRENCY } from "./data.js";

const normalize = (s) => String(s ?? "").trim().toLowerCase();
const sum = (items) => items.reduce((total, e) => total + e.amount, 0);

/**
 * Deterministic business logic over an in-memory expense list. All arithmetic happens here,
 * never in the model. Read functions never mutate the data; only addExpense writes, and it
 * works on this store's own copy (the starter array is untouched; changes reset on restart).
 */
export function createExpenseStore(initialExpenses, monthlyBudget) {
  const items = initialExpenses.map((e) => ({ ...e }));

  const categories = () => [...new Set(items.map((e) => e.category))];

  function getTotalExpenses() {
    return { currency: CURRENCY, totalSpent: sum(items), transactionCount: items.length };
  }

  function getCategoryExpenses(category) {
    const key = normalize(category);
    const matching = items.filter((e) => e.category === key);
    if (!matching.length) {
      return { found: false, category: key, message: "No expenses are recorded for this category.", recordedCategories: categories() };
    }
    return { found: true, currency: CURRENCY, category: key, totalSpent: sum(matching), transactionCount: matching.length };
  }

  function getExpenseBreakdown() {
    const totals = items.reduce((acc, e) => {
      acc[e.category] = (acc[e.category] ?? 0) + e.amount;
      return acc;
    }, {});
    const total = sum(items);
    const breakdown = Object.entries(totals)
      .map(([category, amount]) => ({ category, amount, percentOfTotal: total ? Math.round((amount / total) * 1000) / 10 : 0 }))
      .sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category));
    const top = breakdown[0]?.amount;
    return {
      currency: CURRENCY,
      totalSpent: total,
      breakdown,
      highestCategories: breakdown.filter((b) => b.amount === top).map((b) => b.category),
    };
  }

  function getBudgetStatus(proposedAmount) {
    const totalSpent = sum(items);
    const remaining = monthlyBudget - totalSpent;
    const status = {
      currency: CURRENCY,
      monthlyBudget,
      totalSpent,
      remaining,
      percentUsed: Math.round((totalSpent / monthlyBudget) * 1000) / 10,
      overBudget: remaining < 0,
    };
    if (proposedAmount !== undefined) {
      const remainingAfter = remaining - proposedAmount;
      status.proposedPurchase = {
        amount: proposedAmount,
        withinBudget: remainingAfter >= 0,
        remainingAfterPurchase: remainingAfter,
        exceedsBudgetBy: remainingAfter < 0 ? -remainingAfter : 0,
      };
    }
    return status;
  }

  function addExpense(category, amount) {
    if (!Number.isFinite(amount) || amount <= 0) throw new Error("amount must be a positive finite number");
    const key = normalize(category);
    if (!key) throw new Error("category must be a non-empty string");
    const entry = { id: Math.max(0, ...items.map((e) => e.id)) + 1, category: key, amount };
    items.push(entry);
    return { added: true, expense: { ...entry }, newTotalSpent: sum(items), remaining: monthlyBudget - sum(items) };
  }

  return { getTotalExpenses, getCategoryExpenses, getExpenseBreakdown, getBudgetStatus, addExpense };
}
