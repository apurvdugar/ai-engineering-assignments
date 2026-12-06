import { test } from "node:test";
import assert from "node:assert/strict";
import { tool } from "langchain";
import { z } from "zod";
import { createApp, addDisclosures } from "../src/app.js";
import { createCareerAgent, buildUserMessage, SEARCH_TOOL_NAME } from "../src/agent.js";
import { validateCareerRequest } from "../src/validation.js";
import { ScriptedChatModel } from "./scriptedModel.js";

// A stand-in for Tavily with the same name and result shape.
function fakeSearch(impl) {
  const calls = [];
  const t = tool(async (input) => { calls.push(input); return impl(input); }, {
    name: SEARCH_TOOL_NAME,
    description: "Search the web",
    schema: z.object({ query: z.string() }),
  });
  return { tool: t, calls };
}

async function withServer(agent, fn) {
  const server = createApp({ getAgent: () => agent }).listen(0);
  const { port } = server.address();
  const post = async (body) => {
    const res = await fetch(`http://localhost:${port}/career/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return { status: res.status, json: await res.json() };
  };
  try { await fn(post); } finally { server.close(); }
}

const profile = { targetRole: "Backend Developer", currentSkills: ["JavaScript", "Node.js"], experienceLevel: "Fresher", location: "India" };
const searchResults = { query: "q", results: [{ url: "https://example.com/jobs/backend", title: "Backend jobs", content: "Node.js, SQL, Docker" }] };

test("agent executes the search tool and only the final text is returned", async () => {
  const search = fakeSearch(() => searchResults);
  const model = new ScriptedChatModel([
    { toolCalls: [{ name: SEARCH_TOOL_NAME, args: { query: "backend developer requirements India" } }] },
    "1. Current market requirements ... 6. Sources\nhttps://example.com/jobs/backend",
  ]);
  const agent = createCareerAgent({ model, tools: [search.tool] });
  await withServer(agent, async (post) => {
    const { status, json } = await post(profile);
    assert.equal(status, 200);
    assert.deepEqual(Object.keys(json), ["response"]);
    assert.match(json.response, /Current market requirements/);
    assert.doesNotMatch(json.response, /Note:/); // URL was actually retrieved -> no disclosure
  });
  assert.equal(search.calls.length, 1);
});

test("search failure is disclosed even if the model does not mention it", async () => {
  const search = fakeSearch(() => ({ error: "Tavily API error 401" }));
  const model = new ScriptedChatModel([
    { toolCalls: [{ name: SEARCH_TOOL_NAME, args: { query: "x" } }] },
    "Here is your plan. Source: https://made-up.example.org/report",
  ]);
  await withServer(createCareerAgent({ model, tools: [search.tool] }), async (post) => {
    const { status, json } = await post(profile);
    assert.equal(status, 200);
    assert.match(json.response, /search failed or returned no results/);
    assert.match(json.response, /could not be verified:\nhttps:\/\/made-up\.example\.org\/report/);
  });
});

test("returns 502 when the agent throws or produces no final text", async () => {
  await withServer({ invoke: async () => { throw new Error("upstream"); } }, async (post) => {
    assert.equal((await post(profile)).status, 502);
  });
  await withServer({ invoke: async () => ({ messages: [] }) }, async (post) => {
    assert.equal((await post(profile)).status, 502);
  });
});

test("validation: 400 cases never reach the agent", async () => {
  let invoked = 0;
  const agent = { invoke: async () => { invoked++; return { messages: [] }; } };
  const bad = [
    { ...profile, targetRole: undefined },
    { ...profile, targetRole: "  " },
    { ...profile, currentSkills: "JavaScript" },
    { ...profile, currentSkills: ["ok", 5] },
    { ...profile, currentSkills: [""] },
    { ...profile, location: 3 },
    { ...profile, weeksAvailable: 0 },
    { ...profile, weeksAvailable: 2.5 },
  ];
  await withServer(agent, async (post) => {
    for (const body of bad) assert.equal((await post(body)).status, 400, JSON.stringify(body));
  });
  assert.equal(invoked, 0);
});

test("validation: empty skills allowed, skills de-duplicated, weeks default to 4", () => {
  assert.deepEqual(validateCareerRequest({ ...profile, currentSkills: [] }).value.currentSkills, []);
  const { value } = validateCareerRequest({ ...profile, currentSkills: [" React", "react", "CSS"] });
  assert.deepEqual(value.currentSkills, ["React", "CSS"]);
  assert.equal(value.weeksAvailable, 4);
  assert.equal(validateCareerRequest({ ...profile, weeksAvailable: 8 }).value.weeksAvailable, 8);
});

test("user message carries the profile as delimited data", () => {
  const msg = buildUserMessage({ ...profile, currentSkills: [], weeksAvailable: 4 });
  assert.match(msg, /<student_profile>[\s\S]*complete beginner[\s\S]*Roadmap length: 4 week/);
});

test("addDisclosures flags missing search", () => {
  assert.match(addDisclosures("text", { searchCount: 0, retrievedUrls: new Set() }), /no live web search was performed/);
});
