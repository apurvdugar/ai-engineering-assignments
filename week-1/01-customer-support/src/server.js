import { config, assertModelConfig } from "./config.js";
import { createApp } from "./app.js";
import { generateText } from "./gemini.js";

assertModelConfig();

const app = createApp({ generateText });
app.listen(config.port, () => {
  console.log(`Customer Support Assistant listening on http://localhost:${config.port}`);
  console.log(`Using model: ${config.geminiModel}`);
});
