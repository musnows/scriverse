export function shouldFollowAiFeedAfterScroll(input: {
  previousScrollTop: number;
  scrollTop: number;
  maxScrollTop?: number;
  nearBottom: boolean;
  shouldFollow?: boolean;
}): boolean;
