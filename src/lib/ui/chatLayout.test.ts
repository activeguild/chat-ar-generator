import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CHAT_LAYOUT_KEY,
  clampChatWidth,
  DEFAULT_CHAT_LAYOUT,
  loadChatLayout,
  MIN_CHAT_WIDTH,
  MIN_PREVIEW_WIDTH,
  parseChatLayout,
  saveChatLayout,
} from './chatLayout';

const memory = (initial: Record<string, string> = {}) => {
  const data = new Map(Object.entries(initial));
  return {
    getItem: vi.fn((k: string) => data.get(k) ?? null),
    setItem: vi.fn((k: string, v: string) => {
      data.set(k, v);
    }),
    data,
  };
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('chatLayout', () => {
  it('最小の幅はチャット 280px・プレビュー 320px', () => {
    expect(MIN_CHAT_WIDTH).toBe(280);
    expect(MIN_PREVIEW_WIDTH).toBe(320);
    expect(DEFAULT_CHAT_LAYOUT).toEqual({ collapsed: false, chatWidth: null });
    expect(CHAT_LAYOUT_KEY).toBe('chat-ar-generator:chat-layout');
  });

  it('保存した値を読む。壊れた値・形の違う値は既定にする', () => {
    expect(parseChatLayout('{"collapsed":true,"chatWidth":420}')).toEqual({
      collapsed: true,
      chatWidth: 420,
    });
    expect(parseChatLayout('{"collapsed":false,"chatWidth":null}')).toEqual(DEFAULT_CHAT_LAYOUT);
    for (const raw of [
      null,
      '',
      '{',
      'null',
      '5',
      '"text"',
      '[]',
      '{"collapsed":"yes","chatWidth":420}',
      '{"collapsed":true,"chatWidth":"420"}',
      '{"collapsed":true,"chatWidth":-1}',
      '{"collapsed":true,"chatWidth":1e400}',
      '{"collapsed":true}',
    ]) {
      expect(parseChatLayout(raw)).toEqual(DEFAULT_CHAT_LAYOUT);
    }
    // 小数は画素に丸める
    expect(parseChatLayout('{"collapsed":false,"chatWidth":300.6}')).toEqual({
      collapsed: false,
      chatWidth: 301,
    });
    // 0 はありえない幅なので既定
    expect(parseChatLayout('{"collapsed":false,"chatWidth":0}')).toEqual(DEFAULT_CHAT_LAYOUT);
  });

  it('幅はチャット 280px 以上、プレビューが 320px 残る範囲に詰める', () => {
    // 使える幅 1000px → チャットは 280〜680px
    expect(clampChatWidth(500, 1000)).toBe(500);
    expect(clampChatWidth(279, 1000)).toBe(280);
    expect(clampChatWidth(280, 1000)).toBe(280);
    expect(clampChatWidth(680, 1000)).toBe(680);
    expect(clampChatWidth(681, 1000)).toBe(680);
    expect(clampChatWidth(400.4, 1000)).toBe(400);
    // 両方の最小が収まらない幅では、チャットの最小を優先する
    expect(clampChatWidth(500, 500)).toBe(280);
  });

  it('ブラウザの保存先に読み書きする', () => {
    const storage = memory({ [CHAT_LAYOUT_KEY]: '{"collapsed":true,"chatWidth":360}' });
    expect(loadChatLayout(() => storage)).toEqual({ collapsed: true, chatWidth: 360 });
    expect(storage.getItem).toHaveBeenCalledWith(CHAT_LAYOUT_KEY);
    saveChatLayout(() => storage, { collapsed: false, chatWidth: 512 });
    expect(storage.setItem).toHaveBeenCalledWith(
      CHAT_LAYOUT_KEY,
      '{"collapsed":false,"chatWidth":512}',
    );
    expect(loadChatLayout(() => storage)).toEqual({ collapsed: false, chatWidth: 512 });
  });

  it('保存先が使えないときは既定で始め、保存の失敗はログに出すだけ', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = {
      getItem: () => {
        throw new Error('denied-get');
      },
      setItem: () => {
        throw new Error('denied-set');
      },
    };
    expect(loadChatLayout(() => broken)).toEqual(DEFAULT_CHAT_LAYOUT);
    expect(() => saveChatLayout(() => broken, { collapsed: true, chatWidth: null })).not.toThrow();
    expect(error).toHaveBeenCalledTimes(2);
    expect(error.mock.calls.map((c) => (c[1] as Error).message)).toEqual([
      'denied-get',
      'denied-set',
    ]);
    expect(error.mock.calls[0]?.[0]).toBe('チャットの幅と折りたたみを読めませんでした');
    expect(error.mock.calls[1]?.[0]).toBe('チャットの幅と折りたたみを保存できませんでした');
  });

  it('保存先を取り出すだけで失敗するときも既定で始める', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const denied = () => {
      throw new Error('SecurityError');
    };
    expect(loadChatLayout(denied)).toEqual(DEFAULT_CHAT_LAYOUT);
    expect(() => saveChatLayout(denied, DEFAULT_CHAT_LAYOUT)).not.toThrow();
    expect(error).toHaveBeenCalledTimes(2);
  });
});
