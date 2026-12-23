import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatTabState } from '../../lib/chat/tabTitle';
import { useTabTitle } from './useTabTitle';

const IDLE: ChatTabState = { title: '星', thinking: false, failed: false, asked: false };
const THINKING = { ...IDLE, thinking: true };

function setHidden(hidden: boolean) {
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(hidden);
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

const open = (state: ChatTabState | null) =>
  renderHook((current: ChatTabState | null) => useTabTitle(current), { initialProps: state });

beforeEach(() => {
  document.title = 'chat-ar-generator';
});

describe('useTabTitle', () => {
  it('読み込む前は題名を変えず、読み込んだら変え、離れたら元に戻す', () => {
    const { rerender, unmount } = open(null);
    expect(document.title).toBe('chat-ar-generator');
    rerender(IDLE);
    expect(document.title).toBe('星 | chat-ar-generator');
    rerender({ ...IDLE, title: '月' });
    expect(document.title).toBe('月 | chat-ar-generator');
    unmount();
    expect(document.title).toBe('chat-ar-generator');
  });

  it('隠れている間に終わったら印を付け、表示したら消す', () => {
    const { rerender } = open(THINKING);
    expect(document.title).toBe('考え中… 星 | chat-ar-generator');
    setHidden(true);
    expect(document.title).toBe('考え中… 星 | chat-ar-generator');
    rerender(IDLE);
    expect(document.title).toBe('● 返答あり 星 | chat-ar-generator');
    setHidden(false);
    expect(document.title).toBe('星 | chat-ar-generator');
    setHidden(true);
    expect(document.title).toBe('星 | chat-ar-generator');
  });

  it('隠れたまま次の待ちが始まって終わったら、そのときの状態の印に付け直す', () => {
    setHidden(true);
    const { rerender } = open(THINKING);
    rerender(IDLE);
    rerender(THINKING);
    expect(document.title).toBe('考え中… 星 | chat-ar-generator');
    rerender({ ...IDLE, asked: true });
    expect(document.title).toBe('● 質問あり 星 | chat-ar-generator');
  });

  it('終わった後で失敗と分かったら、印を「要確認」に変える', () => {
    setHidden(true);
    const { rerender } = open(THINKING);
    rerender(IDLE);
    rerender({ ...IDLE, failed: true });
    expect(document.title).toBe('● 要確認 星 | chat-ar-generator');
  });

  it('表示している間に終わったら、その後に隠れても印を付けない', () => {
    const { rerender } = open(THINKING);
    rerender(IDLE);
    setHidden(true);
    expect(document.title).toBe('星 | chat-ar-generator');
  });

  it('待っていないプロジェクトを隠れたタブで開いても、印を付けない', () => {
    setHidden(true);
    const { rerender } = open(null);
    rerender({ ...IDLE, asked: true });
    expect(document.title).toBe('星 | chat-ar-generator');
  });
});
