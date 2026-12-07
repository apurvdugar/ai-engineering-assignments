import { tool } from "langchain";
import { TavilySearch } from "@langchain/tavily";
import { z } from "zod";
import { config } from "./config.js";

export const SEARCH_TOOL_NAME = "tavily_search";

const log = (name, input, result) => console.log(`[tool] ${name} input=${JSON.stringify(input)} -> ${JSON.stringify(result)}`);

const productName = z.string().trim().min(1).max(100).describe("Store product name, e.g. 'ASUS Vivobook' (partial names allowed).");
const money = z.number().finite().nonnegative().max(10_000_000);

/** Wraps catalogue functions as independent LangChain tools. */
export function createCatalogTools(catalog) {
  const searchProduct = tool(
    async (input) => {
      const result = catalog.searchProduct(input.productName);
      log("search_product", input, result);
      return JSON.stringify(result);
    },
    {
      name: "search_product",
      description:
        "Looks up ONE product in OUR store catalogue by name and returns its store price (INR), category, RAM and stock. " +
        "Use for questions about a specific store product's price or details.",
      schema: z.object({ productName }),
    },
  );

  const filterProducts = tool(
    async (input) => {
      const result = catalog.filterProducts(input);
      log("filter_products", input, result);
      return JSON.stringify(result);
    },
    {
      name: "filter_products",
      description:
        "Lists OUR store products in a category, optionally with a maximum price (inclusive, INR) and minimum RAM in GB. " +
        "Results include out-of-stock items with inStock=false. Categories: laptop, accessories.",
      schema: z.object({
        category: z.string().trim().min(1).max(50).describe("'laptop' or 'accessories'."),
        maxPrice: money.optional().describe("Maximum price in INR, inclusive."),
        minRamGB: z.number().int().positive().max(1024).optional().describe("Minimum RAM in GB, e.g. 16."),
      }),
    },
  );

  const checkStock = tool(
    async (input) => {
      const result = catalog.checkStock(input.productName);
      log("check_stock", input, result);
      return JSON.stringify(result);
    },
    {
      name: "check_stock",
      description: "Checks whether ONE product is currently available in OUR store and how many units are in stock.",
      schema: z.object({ productName }),
    },
  );

  // Bonus tool.
  const calculateBundlePrice = tool(
    async (input) => {
      const result = catalog.calculateBundle(input.items, input.budget);
      log("calculate_bundle_price", input, result);
      return JSON.stringify(result);
    },
    {
      name: "calculate_bundle_price",
      description:
        "Calculates the exact combined store price of several selected products (with quantities) and, if a budget is given, " +
        "whether the bundle fits it. Use this instead of adding prices yourself.",
      schema: z.object({
        items: z
          .array(z.object({ productName, quantity: z.number().int().min(1).max(100).default(1) }))
          .min(1)
          .max(20),
        budget: money.optional().describe("Optional total budget in INR."),
      }),
    },
  );

  return [searchProduct, filterProducts, checkStock, calculateBundlePrice];
}

/** External web search: market research only; it cannot know our internal stock. */
export function createSearchTool() {
  return new TavilySearch({
    tavilyApiKey: config.tavilyApiKey,
    maxResults: 5,
    topic: "general",
    searchDepth: "basic",
  });
}
