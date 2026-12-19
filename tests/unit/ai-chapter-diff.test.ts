import { describe, expect, it } from "vitest";
import { chapterApprovalDiff } from "../../src/ai-chapter-diff.js";
// @ts-expect-error 浏览器端渲染模块不提供独立的类型声明。
import { renderWritePlanDetailMarkup } from "../../src/public/ai-interactive.js";

describe("AI 正文审批统一差异", () => {
  it("长章节保留真实行号、重复段落和三行上下文，隐藏中间未改内容", () => {
    const lines = Array.from({ length: 2400 }, (_, i) => `段落 ${i + 1}`);
    const before = lines.join("\n");
    lines[2199] = "结尾";
    lines.splice(5, 1, "新段", "新段");
    const diff = chapterApprovalDiff(before, lines.join("\n"));
    expect(diff).toMatchObject({ added: 3, removed: 2 });
    expect(diff.hunks).toHaveLength(2);
    expect(diff.hunks[0]).toMatchObject({
      oldStart: 3, newStart: 3, oldLines: 7, newLines: 8,
      lines: [" 段落 3", " 段落 4", " 段落 5", "-段落 6", "+新段", "+新段", " 段落 7", " 段落 8", " 段落 9"]
    });
    expect(diff.hunks[1]).toMatchObject({ oldStart: 2197, newStart: 2198 });
  });

  it("追加上千行仍保留末行和空行，新章只标为新增", () => {
    const text = "序\n\n" + "内容\n".repeat(1600) + "末行";
    const diff = chapterApprovalDiff("序", text);
    expect(diff).toMatchObject({ added: 1602, removed: 0 });
    expect(diff.hunks[0]?.lines.slice(0, 2)).toEqual([" 序", "+"]);
    expect(diff.hunks[0]?.lines.at(-1)).toBe("+末行");
    expect(chapterApprovalDiff("", text)).toMatchObject({ added: 1603, removed: 0 });
  });

  it("同章多项操作只渲染一组差异，转义原文并突出字词变化", () => {
    const patch = chapterApprovalDiff("今夜<灯>还亮着。", "明夜<灯>还亮着。");
    const operation = { entityType: "chapter", title: "第一章", targetVersionNo: 1, fields: [{ label: "替换原文" }] };
    const html = renderWritePlanDetailMarkup({ operations: [
      { ...operation, seq: 1, chapterDiff: { ...patch, sequences: [1, 2] } },
      { ...operation, seq: 2 }
    ] });
    expect(html).not.toContain("ai-field-diff-table");
    expect(html.match(/class="chapter-diff-line-number"/gu)).toHaveLength(2);
    expect(html).toContain("@@ -1,1 +1,1 @@");
    expect(html).toContain("<mark>今</mark>夜&lt;灯&gt;");
    expect(html).toContain("<mark>明</mark>夜&lt;灯&gt;");
    expect(html).not.toContain("<灯>");
  });
});
