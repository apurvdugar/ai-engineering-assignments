import { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { AIMessage } from "@langchain/core/messages";

/**
 * A fake chat model for tests: returns pre-scripted AI messages in order, so the real
 * createAgent loop (tool selection -> execution -> final answer) can run without an API key.
 * Each script step is either a string (final answer) or { toolCalls: [{ name, args }] },
 * or a function (messages) => step for answers that depend on tool results.
 */
export class ScriptedChatModel extends BaseChatModel {
  constructor(script, state = { index: 0, seen: [] }) {
    super({});
    this.script = script;
    this.state = state;
  }

  _llmType() {
    return "scripted";
  }

  bindTools() {
    return new ScriptedChatModel(this.script, this.state);
  }

  async _generate(messages) {
    this.state.seen.push(messages);
    let step = this.script[this.state.index++] ?? "";
    if (typeof step === "function") step = step(messages);
    const message =
      typeof step === "string"
        ? new AIMessage(step)
        : new AIMessage({
            content: "",
            tool_calls: step.toolCalls.map((c, i) => ({ ...c, id: `call_${this.state.index}_${i}`, type: "tool_call" })),
          });
    return { generations: [{ text: typeof step === "string" ? step : "", message }] };
  }
}
