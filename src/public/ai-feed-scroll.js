export function shouldFollowAiFeedAfterScroll({ previousScrollTop, scrollTop, maxScrollTop = Infinity, nearBottom, shouldFollow }) {
  if (scrollTop < previousScrollTop) {
    // 快捷指令收起时，原位置会超出新的滚动范围。高度是整数，滚动位置可能带小数。
    const clampedToBottom = previousScrollTop > maxScrollTop + 1 && Math.abs(scrollTop - maxScrollTop) <= 1;
    return shouldFollow === true && clampedToBottom;
  }
  if (scrollTop > previousScrollTop && nearBottom) return true;
  return shouldFollow ?? nearBottom;
}
