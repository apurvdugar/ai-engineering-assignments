import { config, assertModelConfig } from "./config.js";
import { createApp } from "./app.js";
import { getLlm } from "./llm.js";
import { createCareerAgent, createSearchTool } from "./agent.js";

assertModelConfig();

// Model, search tool and agent are created once and reused across requests.
const agent = createCareerAgent({ model: getLlm(), tools: [createSearchTool()] });

const app = createApp({ getAgent: () => agent });
app.listen(config.port, () => {
  console.log(`Career Research Assistant listening on http://localhost:${config.port}`);
  console.log(`Using model: ${config.geminiModel}`);
});
