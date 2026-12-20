export function collectAiPrompts(index, messages) {
  const prompts = new Map(index.map(({ id, preview }) => [id, { id, preview }]));
  for (const message of messages) {
    const id = message.dataset.messageId;
    const preview = prompts.get(id)?.preview || message.dataset.promptPreview;
    // 尚未确认的本地消息没有 ID，用节点本身区分连续发送的消息。
    prompts.set(id || message, { id, preview, message });
  }
  return [...prompts.values()];
}

export function mountAiPromptNavigation(tab, jump) {
  const { feed } = tab;
  const nav = document.createElement("nav");
  nav.className = "ai-prompt-nav";
  nav.setAttribute("aria-label", "定位我的提问");
  const list = document.createElement("div");
  list.className = "ai-prompt-marks";
  const preview = document.createElement("div");
  preview.className = "ai-prompt-preview hidden";
  preview.setAttribute("aria-hidden", "true");
  nav.append(list, preview);
  feed.after(nav);

  let loaded = [];
  let current = null;
  let pending = null;

  function updateCurrent() {
    if (!feed.clientHeight) return;
    const top = feed.getBoundingClientRect().top + 12;
    let active = null;
    for (const prompt of loaded) {
      if (active && prompt.message.getBoundingClientRect().top > top) break;
      active = prompt;
    }
    if (feed.scrollHeight - feed.scrollTop <= feed.clientHeight + 1) {
      // 靠近底部时，多条提问可能对应同一滚动位置。
      active = loaded.find(({ mark, message }) => mark === document.activeElement
        && message.getBoundingClientRect().top >= top - 12) ?? loaded.at(-1);
    }
    const mark = active?.mark;
    if (!mark || mark === current) return;
    current?.removeAttribute("aria-current");
    if (current) current.tabIndex = -1;
    else list.firstElementChild.tabIndex = -1;
    current = mark;
    mark.setAttribute("aria-current", "location");
    mark.tabIndex = 0;
    if (!list.matches(":hover") && !list.querySelector(":focus-visible")) {
      list.scrollTop = mark.offsetTop - (list.clientHeight - mark.offsetHeight) / 2;
    }
  }

  function hidePreview() {
    preview.classList.add("hidden");
  }

  function showPreview(mark) {
    preview.textContent = mark.getAttribute("aria-label");
    preview.classList.remove("hidden");
    const y = mark.offsetTop - list.scrollTop + mark.offsetHeight / 2;
    preview.style.top = `${Math.max(0, Math.min(y - preview.offsetHeight / 2, nav.clientHeight - preview.offsetHeight))}px`;
  }

  function refresh() {
    const prompts = collectAiPrompts(tab.promptIndex ?? [], feed.querySelectorAll(":scope > .user-message"));
    nav.classList.toggle("hidden", !prompts.length);
    loaded = [];
    // 换页时复用标记，保留键盘焦点和定位条自身的滚动位置。
    for (const [index, prompt] of prompts.entries()) {
      let mark = list.children[index];
      if (!mark) {
        mark = document.createElement("button");
        mark.type = "button";
        mark.tabIndex = -1;
        mark.setAttribute("aria-controls", feed.id);
        mark.addEventListener("mouseenter", () => showPreview(mark));
        mark.addEventListener("focus", () => showPreview(mark));
        list.append(mark);
      }
      mark.setAttribute("aria-label", `第 ${index + 1} 条提问：${prompt.preview || "图片消息"}`);
      mark.onclick = async () => {
        hidePreview();
        pending?.abort();
        const request = new AbortController();
        pending = request;
        await jump(tab, prompt, request.signal);
        if (!request.signal.aborted) updateCurrent();
      };
      if (prompt.message) loaded.push({ mark, message: prompt.message });
    }
    while (list.childElementCount > prompts.length) list.lastElementChild.remove();
    if (!loaded.length) {
      hidePreview();
      current?.removeAttribute("aria-current");
      if (current) current.tabIndex = -1;
      current = null;
      if (list.firstElementChild) list.firstElementChild.tabIndex = 0;
      return;
    }
    updateCurrent();
  }

  list.addEventListener("mouseleave", hidePreview);
  list.addEventListener("focusout", hidePreview);
  list.addEventListener("scroll", () => {
    const focused = list.querySelector(":focus-visible");
    if (focused) showPreview(focused);
    else hidePreview();
  });
  list.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      hidePreview();
      return;
    }
    const targets = {
      ArrowUp: event.target.previousElementSibling,
      ArrowDown: event.target.nextElementSibling,
      Home: list.firstElementChild,
      End: list.lastElementChild
    };
    if (!Object.hasOwn(targets, event.key)) return;
    event.preventDefault();
    targets[event.key]?.focus();
  });
  const changes = new MutationObserver(refresh);
  changes.observe(feed, { childList: true });
  const resize = new ResizeObserver(updateCurrent);
  resize.observe(feed);
  feed.addEventListener("scroll", updateCurrent, { passive: true });
  refresh();
  return () => {
    pending?.abort();
    changes.disconnect();
    resize.disconnect();
    feed.removeEventListener("scroll", updateCurrent);
    nav.remove();
  };
}
