export type ChatLayout = {
  collapsed: boolean;
  /** チャットの幅（px）。null は半分ずつ */
  chatWidth: number | null;
};

type LayoutStorage = Pick<Storage, 'getItem' | 'setItem'>;

export const CHAT_LAYOUT_KEY = 'chat-ar-generator:chat-layout';
export const MIN_CHAT_WIDTH = 280;
export const MIN_PREVIEW_WIDTH = 320;
export const DEFAULT_CHAT_LAYOUT: ChatLayout = { collapsed: false, chatWidth: null };

export function parseChatLayout(raw: string | null): ChatLayout {
  let value: unknown;
  try {
    value = JSON.parse(raw ?? '');
  } catch {
    return DEFAULT_CHAT_LAYOUT;
  }
  if (typeof value !== 'object' || value === null) return DEFAULT_CHAT_LAYOUT;
  const { collapsed, chatWidth } = value as Record<string, unknown>;
  if (typeof collapsed !== 'boolean') return DEFAULT_CHAT_LAYOUT;
  if (chatWidth === null) return { collapsed, chatWidth: null };
  if (typeof chatWidth !== 'number' || !Number.isFinite(chatWidth) || chatWidth <= 0) {
    return DEFAULT_CHAT_LAYOUT;
  }
  return { collapsed, chatWidth: Math.round(chatWidth) };
}

/** available はチャットとプレビューに使える幅の合計 */
export function clampChatWidth(width: number, available: number): number {
  return Math.round(Math.max(MIN_CHAT_WIDTH, Math.min(width, available - MIN_PREVIEW_WIDTH)));
}

// window.localStorage は取り出すだけで例外になることがある（Cookie を拒否したブラウザなど）ので、取り出しも try の中で行う
export function loadChatLayout(storage: () => LayoutStorage): ChatLayout {
  try {
    return parseChatLayout(storage().getItem(CHAT_LAYOUT_KEY));
  } catch (error) {
    console.error('チャットの幅と折りたたみを読めませんでした', error);
    return DEFAULT_CHAT_LAYOUT;
  }
}

export function saveChatLayout(storage: () => LayoutStorage, layout: ChatLayout): void {
  try {
    storage().setItem(CHAT_LAYOUT_KEY, JSON.stringify(layout));
  } catch (error) {
    console.error('チャットの幅と折りたたみを保存できませんでした', error);
  }
}
