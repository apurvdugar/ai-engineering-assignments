import { config, assertModelConfig } from "./config.js";
import { createApp } from "./app.js";
import { getLlm } from "./llm.js";
import { createHelpdeskAgent } from "./agent.js";
import { getUniversityInformationTool } from "./tools.js";

assertModelConfig();

const agent = createHelpdeskAgent({ model: getLlm(), tools: [getUniversityInformationTool] });

const app = createApp({ getAgent: () => agent });
app.listen(config.port, () => {
  console.log(`University Helpdesk Agent listening on http://localhost:${config.port}`);
  console.log(`Using model: ${config.geminiModel}`);
});
