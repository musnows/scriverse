import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { collectAiPrompts } from "../../src/public/ai-prompt-navigation.js";

describe("创作助手提问定位", () => {
  const first = { id: "a", preview: "第一问" };
  const second = { id: "b", preview: "第二问" };
  const loaded = { dataset: { messageId: "b", promptPreview: "第二问" } };

  it("跨页保留全部提问顺序，并将已加载的气泡绑定到原位置", () => {
    const latest = { dataset: { messageId: "c", promptPreview: "第三问" } };
    expect(collectAiPrompts([first, second], [loaded, latest])).toEqual([
      first, { ...second, message: loaded }, { id: "c", preview: "第三问", message: latest }
    ]);
    expect(collectAiPrompts([first, second], [])).toEqual([first, second]);
  });

  it("本地连续发送的同文提问各自可跳转，确认后只保留对应的正式消息", () => {
    const pending = { dataset: { promptPreview: "继续" } };
    const next = { dataset: { promptPreview: "继续" } };
    expect(collectAiPrompts([], [pending, next]).map((prompt) => prompt.message)).toEqual([pending, next]);
    expect(collectAiPrompts([second], [loaded])).toEqual([{ ...second, message: loaded }]);
    expect(collectAiPrompts([], [])).toEqual([]);
  });

  it("跨页请求被下一次跳转取消时，迟到的历史页不能覆盖当前消息", async () => {
    const app = readFileSync("src/public/app.js", "utf8");
    const source = app.slice(app.indexOf("async function jumpToAiPrompt("), app.indexOf("function aiConversationMessageHasImages("));
    const renderAiConversationMessages = vi.fn();
    const api = vi.fn(async () => ({ id: "chat", workId: "work", messages: [{ id: "a", role: "user" }] }));
    const jump = runInNewContext(`${source}\njumpToAiPrompt`, {
      URLSearchParams, api, aiConversationMessagePageLimit: 20, renderAiConversationMessages,
      state: { work: { id: "work" } }, aiRequestManager: { hasActive: () => false }
    }) as (tab: object, prompt: typeof first, signal: AbortSignal) => Promise<void>;
    const controller = new AbortController();
    const pending = jump({ id: "tab", conversationId: "chat", workId: "work" }, first, controller.signal);
    controller.abort();
    await pending;
    expect(api).toHaveBeenCalledWith(expect.stringContaining("messageId=a"), { signal: controller.signal });
    expect(renderAiConversationMessages).not.toHaveBeenCalled();
  });
});
