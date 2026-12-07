import { test } from "node:test";
import assert from "node:assert/strict";
import { tool } from "langchain";
import { z } from "zod";
import { createApp, flagUnverifiedLinks } from "../src/app.js";
import { createShoppingAgent } from "../src/agent.js";
import { createCatalogTools, SEARCH_TOOL_NAME } from "../src/tools.js";
import { createCatalog, parseRamGB } from "../src/catalog.js";
import { products } from "../src/data.js";
import { ScriptedChatModel } from "./scriptedModel.js";

const catalog = createCatalog(products);
const names = (r) => r.products.map((p) => p.name);

async function withServer(agent, fn) {
  const server = createApp({ getAgent: () => agent }).listen(0);
  const { port } = server.address();
  const post = async (body) => {
    const res = await fetch(`http://localhost:${port}/shopping/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return { status: res.status, json: await res.json() };
  };
  try { await fn(post); } finally { server.close(); }
}

test("parseRamGB", () => {
  assert.equal(parseRamGB("16GB"), 16);
  assert.equal(parseRamGB(" 8 gb "), 8);
  assert.equal(parseRamGB(undefined), null);
  assert.equal(parseRamGB("lots"), null);
});

test("search_product: exact, partial, unknown and ambiguous", () => {
  assert.equal(catalog.searchProduct("MacBook Air").product.price, 90000);
  assert.equal(catalog.searchProduct("macbook").product.name, "MacBook Air");
  assert.equal(catalog.searchProduct("vivobook").product.name, "ASUS Vivobook");
  assert.equal(catalog.searchProduct("iPhone 15").found, false);
  const amb = createCatalog([...products, { id: 7, name: "MacBook Pro", category: "laptop", price: 150000, stock: 1, ram: "16GB" }]).searchProduct("macbook");
  assert.equal(amb.ambiguous, true);
  assert.equal(amb.candidates.length, 2);
});

test("filter_products: inclusive maxPrice, RAM filter, stock metadata", () => {
  const under60 = catalog.filterProducts({ category: "laptops", maxPrice: 60000 });
  assert.deepEqual(names(under60), ["Lenovo IdeaPad", "ASUS Vivobook", "Dell Inspiron"]);
  assert.equal(under60.products.find((p) => p.name === "Dell Inspiron").inStock, false);
  assert.equal(under60.inStockCount, 2);

  const ram16 = catalog.filterProducts({ category: "laptop", maxPrice: 60000, minRamGB: 16 });
  assert.deepEqual(names(ram16), ["ASUS Vivobook", "Dell Inspiron"]);
  assert.deepEqual(ram16.products.filter((p) => p.inStock).map((p) => p.name), ["ASUS Vivobook"]);

  assert.equal(catalog.filterProducts({ category: "laptop", minRamGB: 32 }).matchCount, 0);
  assert.equal(catalog.filterProducts({ category: "accessories", minRamGB: 8 }).matchCount, 0); // no RAM field
  assert.equal(catalog.filterProducts({ category: "accessory", maxPrice: 2000 }).products[0].name, "Logitech Mouse");
  assert.equal(catalog.filterProducts({ category: "phones" }).matchCount, 0);
});

test("check_stock", () => {
  assert.equal(catalog.checkStock("Dell Inspiron").inStock, false);
  assert.equal(catalog.checkStock("ASUS Vivobook").stock, 5);
  assert.equal(catalog.checkStock("Pixel").found, false);
});

test("bonus: bundle price and budget check", () => {
  const r = catalog.calculateBundle([{ productName: "ASUS Vivobook", quantity: 1 }, { productName: "Logitech Mouse", quantity: 1 }, { productName: "Mechanical Keyboard", quantity: 1 }], 60000);
  assert.equal(r.total, 60000);
  assert.equal(r.withinBudget, true); // inclusive
  assert.equal(r.difference, 0);
  const bad = catalog.calculateBundle([{ productName: "Dell Inspiron", quantity: 1 }, { productName: "Unknown", quantity: 1 }]);
  assert.equal(bad.allAvailable, false);
  assert.equal(bad.problems.length, 2);
});

test("tools: Zod rejects invalid arguments", async () => {
  const [search, filter, , bundle] = createCatalogTools(catalog);
  await assert.rejects(() => search.invoke({ productName: "" }));
  await assert.rejects(() => filter.invoke({ category: "laptop", maxPrice: -1 }));
  await assert.rejects(() => filter.invoke({ category: "laptop", minRamGB: 0 }));
  await assert.rejects(() => bundle.invoke({ items: [] }));
  const ok = JSON.parse(await filter.invoke({ category: "laptop", maxPrice: 60000, minRamGB: 16 }));
  assert.equal(ok.matchCount, 2);
});

test("agent coordinates an internal tool and web search; only final text is returned", async () => {
  const searchCalls = [];
  const fakeSearch = tool(async (input) => { searchCalls.push(input); return { results: [{ url: "https://shop.example.com/vivobook", title: "Vivobook", content: "INR 52,990" }] }; }, {
    name: SEARCH_TOOL_NAME, description: "web search", schema: z.object({ query: z.string() }),
  });
  const model = new ScriptedChatModel([
    { toolCalls: [{ name: "search_product", args: { productName: "ASUS Vivobook" } }, { name: SEARCH_TOOL_NAME, args: { query: "ASUS Vivobook 16GB price India" } }] },
    "Our store price: INR 55,000. Online: INR 52,990 (https://shop.example.com/vivobook). Exact configuration may differ.",
  ]);
  await withServer(createShoppingAgent({ model, tools: [...createCatalogTools(catalog), fakeSearch] }), async (post) => {
    const { status, json } = await post({ prompt: "Compare ASUS Vivobook with online prices" });
    assert.equal(status, 200);
    assert.deepEqual(Object.keys(json), ["response"]);
    assert.doesNotMatch(json.response, /could not be verified/);
  });
  assert.equal(searchCalls.length, 1);
});

test("unverified links are flagged", () => {
  const out = flagUnverifiedLinks("See https://fake.example.net/deal.", new Set(["https://real.example.com"]));
  assert.match(out, /could not be verified:\nhttps:\/\/fake\.example\.net\/deal$/);
});

test("400 for invalid prompts, 502 for agent failures", async () => {
  let invoked = 0;
  await withServer({ invoke: async () => { invoked++; throw new Error("x"); } }, async (post) => {
    for (const body of [{}, { prompt: "" }, { prompt: "  " }, { prompt: [] }]) assert.equal((await post(body)).status, 400);
    assert.equal(invoked, 0);
    assert.equal((await post({ prompt: "hi" })).status, 502);
  });
});
