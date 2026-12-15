import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { shouldFollowAiFeedAfterScroll } from "../../src/public/ai-feed-scroll.js";

describe("AI feed scroll intent", () => {
  const application = readFileSync("src/public/app.js", "utf8");
  const layoutSource = application.slice(application.indexOf("function finishAiStreamLayout("), application.indexOf("function shouldRenderAiProcessStep("));

  it.each([
    { following: true, anchored: true, scrollTop: 2400, expected: 400 },
    { following: false, anchored: true, scrollTop: 2400, expected: 400 },
    { following: false, anchored: false, scrollTop: 2400, expected: 400 },
    { following: false, anchored: false, scrollTop: 50, expected: 50 }
  ])("折叠时保留跟随或阅读位置 $following / $anchored / $scrollTop", ({ following, anchored, scrollTop, expected }) => {
    const feed = { scrollTop, getBoundingClientRect: () => ({ top: 100 }) };
    const tops = new WeakMap([[feed, feed.scrollTop]]);
    let bodyOffset = 2200;
    const body = { getBoundingClientRect: () => ({ top: bodyOffset - feed.scrollTop }) };
    const finish = runInNewContext(`${layoutSource}\nfinishAiStreamLayout`, {
      aiFeedLastScrollTops: tops,
      aiFeedAutoScrollStates: new WeakMap([[feed, following]]),
      renderAiProcessSteps() {
        bodyOffset -= 2000;
        if (anchored) feed.scrollTop -= 2000;
      }
    }) as (feed: object, message: object, body: object, steps: unknown[], duration: number) => void;
    finish(feed, {}, body, [], 123);
    expect(feed.scrollTop).toBe(expected);
    expect(tops.get(feed)).toBe(expected);
    expect(shouldFollowAiFeedAfterScroll({
      previousScrollTop: tops.get(feed)!, scrollTop: feed.scrollTop, nearBottom: true, shouldFollow: following
    })).toBe(following);
  });

  it.each([
    { previousScrollTop: 236, scrollTop: 198, maxScrollTop: 198 },
    { previousScrollTop: 356.5, scrollTop: 318.5, maxScrollTop: 318 },
    { previousScrollTop: 35, scrollTop: 0, maxScrollTop: 0 }
  ])("快捷指令收起后仍跟随浏览器调整后的底部 $scrollTop", (position) => {
    expect(shouldFollowAiFeedAfterScroll({ ...position, nearBottom: true, shouldFollow: true })).toBe(true);
    expect(shouldFollowAiFeedAfterScroll({ ...position, nearBottom: true, shouldFollow: false })).toBe(false);
  });

  it("布局收缩期间手动滚离底部仍然暂停跟随", () => {
    expect(shouldFollowAiFeedAfterScroll({
      previousScrollTop: 236,
      scrollTop: 190,
      maxScrollTop: 198,
      nearBottom: true,
      shouldFollow: true
    })).toBe(false);
  });

  it("stops following after any upward movement, including within the bottom threshold", () => {
    expect(shouldFollowAiFeedAfterScroll({
      previousScrollTop: 100,
      scrollTop: 90,
      maxScrollTop: 100,
      nearBottom: true,
      shouldFollow: true
    })).toBe(false);
  });

  it("resumes following after downward movement reaches the bottom", () => {
    expect(shouldFollowAiFeedAfterScroll({
      previousScrollTop: 90,
      scrollTop: 100,
      nearBottom: true,
      shouldFollow: false
    })).toBe(true);
  });

  it("keeps manual scrolling paused while moving toward the bottom", () => {
    expect(shouldFollowAiFeedAfterScroll({
      previousScrollTop: 30,
      scrollTop: 45,
      nearBottom: false,
      shouldFollow: false
    })).toBe(false);
  });
});
