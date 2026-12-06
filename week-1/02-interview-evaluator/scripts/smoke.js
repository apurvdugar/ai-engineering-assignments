// Sends every request in test-requests.json to a running server and prints the results.
// Usage: npm start (in one terminal), then: npm run smoke
import { readFile } from "node:fs/promises";

const BASE_URL = process.env.BASE_URL || `http://localhost:${process.env.PORT || 3002}`;
const ENDPOINT = "/interview/evaluate";

const cases = JSON.parse(await readFile(new URL("../test-requests.json", import.meta.url), "utf8"));

for (const { name, body } of cases) {
  const res = await fetch(BASE_URL + ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  console.log(`\n=== ${name} ===`);
  console.log(`Request: ${JSON.stringify(body)}`);
  console.log(`HTTP ${res.status}`);
  console.log(json.response ?? JSON.stringify(json, null, 2));
}
