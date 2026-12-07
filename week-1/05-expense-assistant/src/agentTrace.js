import { extractText } from "./llm.js";

const typeOf = (m) => (typeof m?._getType === "function" ? m._getType() : m?.type);

/** Returns the text of the last AI message that is a final answer (not a tool request). */
export function extractFinalText(messages = []) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (typeOf(m) !== "ai") continue;
    if (m.tool_calls?.length) return ""; // run ended on a tool request: no final answer
    return extractText(m);
  }
  return "";
}

function tryParse(content) {
  if (typeof content !== "string") return content;
  try { return JSON.parse(content); } catch { return content; }
}

/**
 * Walks the agent's message history and returns every tool call paired with its result.
 * A ToolMessage only exists when the runtime actually executed the tool.
 */
export function collectToolRuns(messages = []) {
  const results = new Map();
  for (const m of messages) {
    if (typeOf(m) === "tool") results.set(m.tool_call_id, tryParse(m.content));
  }
  const runs = [];
  for (const m of messages) {
    if (typeOf(m) !== "ai") continue;
    for (const call of m.tool_calls ?? []) {
      runs.push({ name: call.name, args: call.args, executed: results.has(call.id), result: results.get(call.id) });
    }
  }
  return runs;
}

/** Logs tool executions to the terminal (server-side only; never sent to clients). */
export function logToolRuns(label, runs, summarize = (r) => JSON.stringify(r)?.slice(0, 200)) {
  if (!runs.length) {
    console.log(`[${label}] no tools were called`);
    return;
  }
  for (const run of runs) {
    console.log(`[${label}] tool=${run.name} args=${JSON.stringify(run.args)} executed=${run.executed}`);
    if (run.executed) console.log(`[${label}]   -> ${summarize(run.result, run)}`);
  }
}
