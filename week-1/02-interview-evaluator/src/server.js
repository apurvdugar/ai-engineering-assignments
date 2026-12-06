import { config, assertModelConfig } from "./config.js";
import { createApp } from "./app.js";
import { getLlm } from "./llm.js";

assertModelConfig();

const app = createApp({ getLlm });
app.listen(config.port, () => {
  console.log(`Interview Feedback System listening on http://localhost:${config.port}`);
  console.log(`Using model: ${config.geminiModel}`);
});
