import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

const application = readFileSync(new URL("../../src/public/app.js", import.meta.url), "utf8");
const saveSource = application.slice(
  application.indexOf("function chapterDraftSnapshot("),
  application.indexOf("async function confirmDiscardChanges(")
);

function createEditor() {
  const chapter = { id: "chapter-1", title: "第一章", content: "原文" };
  const state = { chapter, work: { id: "work-1" } };
  const content = { value: "初稿" };
  const api = vi.fn(async (_path: string, { body }: { body: { content: string; source: string } }) => ({
    ...chapter, content: body.content
  }));
  const annotations = vi.fn(async () => {});
  const reminders = vi.fn(async () => {});
  const confirm = vi.fn(async () => true);
  let reads = 0;
  const persist = runInNewContext(`${saveSource}\npersistChapter`, {
    state, api,
    $: (selector: string) => selector === "#chapter-content" ? content : { value: chapter.title },
    canEditProse: () => true,
    chapterEditorReadOnly: false,
    collaborationAutoSaveDisabled: false,
    chapterAutoSaveTimer: null,
    chapterSaveInFlight: null,
    lastSavedChapterSnapshot: null,
    MAX_CHAPTER_LINE_IDS: 10000,
    syncChapterDraftLineIds: () => {
      // 限制重复读取次数，避免回归时微任务循环阻塞测试进程。
      if (++reads > 30) throw new Error("Repeated draft reads while saving");
      return [];
    },
    refreshPresence: vi.fn(),
    confirmConcurrentSave: confirm,
    loadChapterAnnotationCounts: annotations,
    loadChapterForeshadowReminders: reminders,
    setSaveState: vi.fn(),
    mergeChapterDirectoryEntry: vi.fn(),
    resetChapterDraftLineIds: vi.fn(),
    renderTree: vi.fn(),
    updateChapterStats: vi.fn(),
    toast: vi.fn(),
    setTimeout: vi.fn(),
    clearTimeout: vi.fn()
  }) as (options?: { automatic: boolean }) => Promise<typeof chapter | null>;
  return { persist, api, state, content, annotations, reminders, confirm };
}

describe("章节保存重叠", () => {
  it.each(["annotations", "reminders"] as const)("等待 %s 完成后只提交一次最新正文", async (stage) => {
    const editor = createEditor();
    const { persist, api } = editor;
    let resume!: () => void;
    const pending = new Promise<void>((resolve) => { resume = resolve; });
    editor[stage].mockReturnValueOnce(pending);
    const first = persist({ automatic: true });
    await vi.waitFor(() => expect(editor[stage]).toHaveBeenCalledOnce());
    editor.content.value = "第二稿";
    const saves = Promise.all([first, persist(), persist()]);
    editor.content.value = "定稿";
    setImmediate(resume);
    const [, manual, duplicate] = await saves;
    expect(api.mock.calls.map(([, { body }]) => [body.content, body.source])).toEqual([
      ["初稿", "auto"], ["定稿", "manual"]
    ]);
    expect(manual?.content).toBe("定稿");
    expect(duplicate?.content).toBe("定稿");
  });

  it("协作确认取消后同时等待的保存不会再次提交", async () => {
    const { persist, api, confirm } = createEditor();
    confirm.mockResolvedValueOnce(false);
    expect(await Promise.all([persist(), persist()])).toEqual([null, null]);
    expect(confirm).toHaveBeenCalledOnce();
    expect(api).not.toHaveBeenCalled();
  });

  it("切换章节后放弃旧章节的等待请求，允许新章节保存", async () => {
    const { persist, api, state, content } = createEditor();
    const first = persist();
    const queued = persist();
    state.chapter = { ...state.chapter, id: "chapter-2" };
    content.value = "新章正文";
    const next = persist();
    expect(await first).toBeNull();
    expect(await queued).toBeNull();
    expect((await next)?.content).toBe("新章正文");
    expect(api).toHaveBeenCalledOnce();
    expect(api.mock.calls[0]?.[0]).toBe("/api/chapters/chapter-2");
  });

  it("保存失败后可以再次提交", async () => {
    const { persist, api, content } = createEditor();
    api.mockRejectedValueOnce(new Error("Save failed"));
    expect(await persist({ automatic: true })).toBeNull();
    content.value = "重试稿";
    expect((await persist())?.content).toBe("重试稿");
    expect(api).toHaveBeenCalledTimes(2);
  });
});
