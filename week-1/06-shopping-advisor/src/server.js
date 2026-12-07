import { config, assertModelConfig } from "./config.js";
import { createApp } from "./app.js";
import { getLlm } from "./llm.js";
import { createShoppingAgent } from "./agent.js";
import { createCatalogTools, createSearchTool } from "./tools.js";
import { createCatalog } from "./catalog.js";
import { products } from "./data.js";

assertModelConfig();

const catalog = createCatalog(products);
const agent = createShoppingAgent({
  model: getLlm(),
  tools: [...createCatalogTools(catalog), createSearchTool()],
});

const app = createApp({ getAgent: () => agent });
app.listen(config.port, () => {
  console.log(`Shopping Advisor listening on http://localhost:${config.port}`);
  console.log(`Using model: ${config.geminiModel}`);
});
