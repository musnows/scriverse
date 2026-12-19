import { diffChars, structuredPatch, type StructuredPatchHunk } from "diff";

type Highlight = [start: number, end: number];
type ChapterHunk = StructuredPatchHunk & { highlights: Record<number, Highlight[]> };

// 仅比较同一变更块内成对的行。大段重写时保留整行底色，限制字符级比较的开销。
function highlightPairs(lines: string[], budget: { remaining: number }): Record<number, Highlight[]> {
  const highlights: Record<number, Highlight[]> = {};
  let index = 0;
  while (index < lines.length && budget.remaining > 0) {
    if (!lines[index]?.startsWith("-")) {
      index += 1;
      continue;
    }
    const removed = index;
    while (lines[index]?.startsWith("-")) index += 1;
    const added = index;
    while (lines[index]?.startsWith("+")) index += 1;
    const pairs = Math.min(added - removed, index - added, budget.remaining);
    for (let pair = 0; pair < pairs; pair += 1) {
      const left = removed + pair;
      const right = added + pair;
      const before = lines[left]!.slice(1);
      const after = lines[right]!.slice(1);
      if (!before || !after || before.length + after.length > 32_000) continue;
      budget.remaining -= 1;
      const parts = diffChars(before, after, { maxEditLength: 128 });
      if (!parts || !parts.some((part) => !part.added && !part.removed)) continue;
      let oldOffset = 0;
      let newOffset = 0;
      for (const part of parts) {
        const length = part.value.length;
        if (part.removed) (highlights[left] ??= []).push([oldOffset, oldOffset + length]);
        if (part.added) (highlights[right] ??= []).push([newOffset, newOffset + length]);
        if (!part.added) oldOffset += length;
        if (!part.removed) newOffset += length;
      }
    }
  }
  return highlights;
}

// 正文最后一行一般没有换行符，统一补齐以免仅追加时误标最后一段被替换。
function asFile(text: string): string {
  return text ? text.replace(/\r\n?/gu, "\n") + "\n" : "";
}

export function chapterApprovalDiff(before: string, after: string) {
  const original = asFile(before);
  const edited = asFile(after);
  const patch = original && edited
    ? structuredPatch("", "", original, edited, "", "", { context: 3, maxEditLength: 1024 })
    : null;
  // 超过编辑距离上限时仍完整展示变更，不截断长章节。
  const hunks = patch?.hunks ?? contiguousChange(original, edited);
  let added = 0;
  let removed = 0;
  const budget = { remaining: 256 };
  const changes: ChapterHunk[] = hunks.map((hunk) => {
    for (const line of hunk.lines) {
      if (line.startsWith("+")) added += 1;
      if (line.startsWith("-")) removed += 1;
    }
    return { ...hunk, highlights: highlightPairs(hunk.lines, budget) };
  });
  return { added, removed, hunks: changes };
}

function contiguousChange(original: string, edited: string): StructuredPatchHunk[] {
  const before = original ? original.slice(0, -1).split("\n") : [];
  const after = edited ? edited.slice(0, -1).split("\n") : [];
  const length = Math.min(before.length, after.length);
  let start = 0;
  let tail = 0;
  while (start < length && before[start] === after[start]) start += 1;
  if (start === before.length && start === after.length) return [];
  while (tail < length - start && before.at(-1 - tail) === after.at(-1 - tail)) tail += 1;
  const from = Math.max(0, start - 3);
  const omitted = Math.max(0, tail - 3);
  return [{
    oldStart: from + 1, newStart: from + 1,
    oldLines: before.length - omitted - from, newLines: after.length - omitted - from,
    lines: [
      ...before.slice(from, start).map((line) => " " + line),
      ...before.slice(start, before.length - tail).map((line) => "-" + line),
      ...after.slice(start, after.length - tail).map((line) => "+" + line),
      ...before.slice(before.length - tail, before.length - omitted).map((line) => " " + line)
    ]
  }];
}
