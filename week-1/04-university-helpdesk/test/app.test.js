import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.js";
import { createHelpdeskAgent, SYSTEM_PROMPT } from "../src/agent.js";
import { getUniversityInformation } from "../src/lookup.js";
import { getUniversityInformationTool } from "../src/tools.js";
import { ScriptedChatModel } from "./scriptedModel.js";

async function withServer(agent, fn) {
  const server = createApp({ getAgent: () => agent }).listen(0);
  const { port } = server.address();
  const post = async (body) => {
    const res = await fetch(`http://localhost:${port}/helpdesk/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return { status: res.status, json: await res.json() };
  };
  try { await fn(post); } finally { server.close(); }
}

test("lookup: exact, case/space-insensitive and alias matches", () => {
  assert.equal(getUniversityInformation("attendance").information, "Students must maintain a minimum attendance of 75%.");
  assert.equal(getUniversityInformation("  FEES ").topic, "fees");
  assert.equal(getUniversityInformation("Exams").topic, "examination");
  assert.equal(getUniversityInformation("late_submission").topic, "assignments");
});

test("lookup: unknown topic returns a not-found result", () => {
  const r = getUniversityInformation("hostel wifi");
  assert.equal(r.found, false);
  assert.ok(r.availableTopics.includes("library"));
});

test("tool: valid input returns JSON, invalid input fails Zod validation", async () => {
  const ok = JSON.parse(await getUniversityInformationTool.invoke({ topic: "library" }));
  assert.deepEqual(ok, { found: true, topic: "library", information: "The library is open from 8 AM to 10 PM." });
  const missing = JSON.parse(await getUniversityInformationTool.invoke({ topic: "parking" }));
  assert.equal(missing.found, false);
  await assert.rejects(() => getUniversityInformationTool.invoke({ topic: 42 }));
  await assert.rejects(() => getUniversityInformationTool.invoke({}));
});

test("system prompt does not contain the policies (they must come from the tool)", () => {
  assert.doesNotMatch(SYSTEM_PROMPT, /75%|December|8 AM|10%/);
});

test("agent executes the tool for multiple topics and returns only final text", async () => {
  const model = new ScriptedChatModel([
    { toolCalls: [{ name: "get_university_information", args: { topic: "examination" } }, { name: "get_university_information", args: { topic: "fees" } }] },
    (messages) => {
      const toolOutputs = messages.filter((m) => m._getType() === "tool").map((m) => m.content).join(" ");
      assert.match(toolOutputs, /December 15/);
      assert.match(toolOutputs, /December 5/);
      return "Exams begin on December 15 and fees are due by December 5.";
    },
  ]);
  await withServer(createHelpdeskAgent({ model, tools: [getUniversityInformationTool] }), async (post) => {
    const { status, json } = await post({ prompt: "When are exams and fees due?" });
    assert.equal(status, 200);
    assert.deepEqual(json, { response: "Exams begin on December 15 and fees are due by December 5." });
  });
});

test("400 for invalid prompts, 502 for agent failures", async () => {
  let invoked = 0;
  await withServer({ invoke: async () => { invoked++; throw new Error("x"); } }, async (post) => {
    for (const body of [{}, { prompt: "" }, { prompt: "   " }, { prompt: 7 }, { prompt: "a".repeat(1001) }]) {
      assert.equal((await post(body)).status, 400);
    }
    assert.equal(invoked, 0);
    assert.equal((await post({ prompt: "hello" })).status, 502);
  });
});
