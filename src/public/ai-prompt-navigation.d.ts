type PromptPreview = { id: string; preview: string };
type PromptElement = { dataset: { messageId?: string; promptPreview?: string } };
type PromptTarget<T> = { id?: string; preview?: string; message?: T };

export function collectAiPrompts<T extends PromptElement>(
  index: PromptPreview[],
  messages: Iterable<T>
): PromptTarget<T>[];

export function mountAiPromptNavigation<T extends { feed: HTMLElement; promptIndex?: PromptPreview[] }>(
  tab: T,
  jump: (tab: T, prompt: PromptTarget<HTMLElement>, signal: AbortSignal) => Promise<void>
): () => void;
