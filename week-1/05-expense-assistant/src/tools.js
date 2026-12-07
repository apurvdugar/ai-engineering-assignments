import { tool } from "langchain";
import { z } from "zod";

const log = (name, input, result) => console.log(`[tool] ${name} input=${JSON.stringify(input)} -> ${JSON.stringify(result)}`);

const amount = z.number().finite().positive().max(10_000_000);

/** Builds the four read-only tools (and the optional add_expense tool) over an expense store. */
export function createExpenseTools(store) {
  const getTotalExpenses = tool(
    async (input) => {
      const result = store.getTotalExpenses();
      log("get_total_expenses", input, result);
      return JSON.stringify(result);
    },
    {
      name: "get_total_expenses",
      description: "Returns the user's total expenditure (INR) for the month and the number of transactions.",
      schema: z.object({}),
    },
  );

  const getCategoryExpenses = tool(
    async (input) => {
      const result = store.getCategoryExpenses(input.category);
      log("get_category_expenses", input, result);
      return JSON.stringify(result);
    },
    {
      name: "get_category_expenses",
      description:
        "Returns the total spent (INR) in ONE spending category, e.g. food, travel, shopping, entertainment, utilities. " +
        "Returns found=false and the recorded categories when nothing is recorded for that category.",
      schema: z.object({
        category: z.string().trim().min(1).max(50).describe("A single lowercase category name, e.g. 'food'."),
      }),
    },
  );

  const getExpenseBreakdown = tool(
    async (input) => {
      const result = store.getExpenseBreakdown();
      log("get_expense_breakdown", input, result);
      return JSON.stringify(result);
    },
    {
      name: "get_expense_breakdown",
      description:
        "Returns spending grouped by category (amount and % of total), sorted from highest to lowest, plus the highest category. " +
        "Use it to compare categories or to ground saving suggestions.",
      schema: z.object({}),
    },
  );

  const getBudgetStatus = tool(
    async (input) => {
      const result = store.getBudgetStatus(input.proposedAmount);
      log("get_budget_status", input, result);
      return JSON.stringify(result);
    },
    {
      name: "get_budget_status",
      description:
        "Returns the monthly budget, total spent and remaining balance (INR). " +
        "Pass proposedAmount to check whether an additional purchase fits; the result then includes withinBudget, " +
        "remainingAfterPurchase and exceedsBudgetBy, calculated exactly.",
      schema: z.object({
        proposedAmount: amount.optional().describe("Optional amount in INR of a planned additional expense."),
      }),
    },
  );

  // Bonus: write tool. Authorization is enforced here in application code via the per-request
  // runtime context (set from the HTTP request), not by model instructions.
  const addExpense = tool(
    async (input, runtime) => {
      if (runtime?.context?.authorizeChanges !== true) {
        const result = {
          added: false,
          reason: "Not authorized. Adding an expense requires explicit authorization: resend the request with \"authorizeChanges\": true.",
        };
        log("add_expense", input, result);
        return JSON.stringify(result);
      }
      const result = store.addExpense(input.category, input.amount);
      log("add_expense", input, result);
      return JSON.stringify({ ...result, note: "Stored in memory only; changes reset when the server restarts." });
    },
    {
      name: "add_expense",
      description:
        "Records a NEW expense. Only use when the user explicitly asks to add/record an expense with a category and amount. " +
        "Never use it to answer questions or for hypothetical purchases.",
      schema: z.object({
        category: z.string().trim().min(1).max(50).describe("Lowercase category name, e.g. 'food'."),
        amount: amount.describe("Positive amount in INR."),
      }),
    },
  );

  return { readTools: [getTotalExpenses, getCategoryExpenses, getExpenseBreakdown, getBudgetStatus], addExpense };
}
