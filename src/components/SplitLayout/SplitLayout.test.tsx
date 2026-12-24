import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHAT_LAYOUT_KEY } from '../../lib/ui/chatLayout';
import { SplitLayout } from './SplitLayout';

const chat = (collapseButton: ReactNode) => (
  <section aria-label="チャット">
    <h1>見出し</h1>
    {collapseButton}
    <textarea aria-label="メッセージ" />
  </section>
);

const renderLayout = () => render(<SplitLayout chat={chat} preview={<p>プレビューの中身</p>} />);

// jsdom は配置を計算しないので、チャット・プレビューの枠の幅を差し替える
const setWidths = (chatWidth: number, previewWidth: number) => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    const width = this.dataset.pane === 'chat' ? chatWidth : previewWidth;
    return {
      width,
      height: 600,
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: width,
      bottom: 600,
      toJSON: () => ({}),
    };
  });
};

const saved = () => JSON.parse(window.localStorage.getItem(CHAT_LAYOUT_KEY) ?? 'null');

// jsdom には ResizeObserver が無いので、見張られている枠と、変化を知らせる関数を記録する偽物を使う
const observers: {
  callback: () => void;
  targets: Element[];
  disconnect: ReturnType<typeof vi.fn>;
}[] = [];
class FakeResizeObserver {
  entry;
  constructor(callback: () => void) {
    this.entry = { callback, targets: [] as Element[], disconnect: vi.fn() };
    observers.push(this.entry);
  }
  observe(target: Element) {
    this.entry.targets.push(target);
  }
  disconnect() {
    this.entry.disconnect();
  }
}

beforeEach(() => {
  window.localStorage.clear();
  observers.length = 0;
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
});

afterEach(() => {
  window.localStorage.clear();
});

describe('SplitLayout', () => {
  it('プレビューの枠に欄を重ね、覆っている間は欄のほかを操作させない（たたんでいても）', () => {
    const { rerender } = render(<SplitLayout chat={(b) => b} preview="見本" panel="欄" />);
    const pane = document.querySelector('[data-pane="preview"]');
    expect(pane).toHaveTextContent('見本欄');
    expect(document.querySelector('[inert]')).toBeNull();
    rerender(<SplitLayout chat={(b) => b} preview="見本" panel="欄" covered />);
    const inert = () => [...document.querySelectorAll('[inert]')].map((e) => e.className);
    expect(inert()).toEqual(['chatPane', 'preview']);
    fireEvent.click(document.querySelector('[data-pane="chat"] button') as Element);
    expect(inert()).toEqual(['strip', 'chatPane', 'preview']);
  });

  it('既定は半分ずつで、境目とたたむボタンを出す', () => {
    setWidths(500, 500);
    const { container } = renderLayout();
    const root = container.firstElementChild as HTMLElement;
    expect(root).toHaveClass('screen');
    expect(root).not.toHaveClass('resized');
    expect(root).not.toHaveClass('collapsed');
    expect(root.style.getPropertyValue('--chat-width')).toBe('');
    const divider = screen.getByRole('separator', { name: 'チャットとプレビューの境目' });
    expect(divider).toHaveAttribute('aria-orientation', 'vertical');
    expect(divider).toHaveAttribute('tabindex', '0');
    expect(divider).toHaveAttribute('aria-valuemin', '280');
    expect(divider).toHaveAttribute('aria-valuemax', '680');
    expect(divider).toHaveAttribute('aria-valuenow', '500');
    expect(divider).toHaveClass('divider');
    expect(screen.getByRole('button', { name: 'チャットをたたむ' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'チャットをたたむ' })).toHaveTextContent('');
    expect(screen.queryByRole('button', { name: 'チャットを開く' })).toBeNull();
    expect(screen.getByText('プレビューの中身').parentElement).toHaveClass('preview');
    expect(screen.getByRole('region', { name: 'チャット' }).parentElement).toHaveClass('chatPane');
  });

  it('たたむとアイコンのボタンだけが残り、開くと元に戻る。入力中の文は消えない', async () => {
    setWidths(500, 500);
    const user = userEvent.setup();
    const { container } = renderLayout();
    const root = container.firstElementChild as HTMLElement;
    await user.type(screen.getByRole('textbox', { name: 'メッセージ' }), '途中の文');
    await user.click(screen.getByRole('button', { name: 'チャットをたたむ' }));

    expect(root).toHaveClass('collapsed');
    const open = screen.getByRole('button', { name: 'チャットを開く' });
    expect(open).toHaveAttribute('title', 'チャットを開く');
    expect(open.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(open.parentElement).toHaveClass('strip');
    expect(open).toHaveFocus();
    expect(screen.queryByRole('region', { name: 'チャット' })).toBeNull();
    expect(screen.queryByRole('separator')).toBeNull();
    expect(screen.getByText('プレビューの中身')).toBeVisible();
    expect(saved()).toEqual({ collapsed: true, chatWidth: null });

    await user.click(open);
    expect(root).not.toHaveClass('collapsed');
    expect(screen.queryByRole('button', { name: 'チャットを開く' })).toBeNull();
    expect(screen.getByRole('textbox', { name: 'メッセージ' })).toHaveValue('途中の文');
    expect(screen.getByRole('button', { name: 'チャットをたたむ' })).toHaveFocus();
    expect(screen.getByRole('separator')).toBeInTheDocument();
    expect(saved()).toEqual({ collapsed: false, chatWidth: null });
  });

  it('境目をドラッグすると幅が変わり、最小の幅で止まる', () => {
    setWidths(500, 600);
    const { container } = renderLayout();
    const root = container.firstElementChild as HTMLElement;
    const divider = screen.getByRole('separator');
    const capture = vi.fn();
    const release = vi.fn();
    divider.setPointerCapture = capture;
    divider.releasePointerCapture = release;

    // ドラッグしていないときの移動・離す操作は無視する
    fireEvent.pointerMove(divider, { clientX: 900, pointerId: 1 });
    fireEvent.pointerUp(divider, { clientX: 900, pointerId: 1 });
    expect(root).not.toHaveClass('resized');
    expect(release).not.toHaveBeenCalled();

    fireEvent.pointerDown(divider, { clientX: 100, pointerId: 1, button: 0 });
    expect(capture).toHaveBeenCalledWith(1);
    fireEvent.pointerMove(divider, { clientX: 160, pointerId: 1 });
    expect(root).toHaveClass('resized');
    expect(root.style.getPropertyValue('--chat-width')).toBe('560px');
    expect(divider).toHaveAttribute('aria-valuenow', '560');
    fireEvent.pointerMove(divider, { clientX: -1000, pointerId: 1 });
    expect(root.style.getPropertyValue('--chat-width')).toBe('280px');
    fireEvent.pointerMove(divider, { clientX: 2000, pointerId: 1 });
    // 使える幅 1100px からプレビューの 320px を残す
    expect(root.style.getPropertyValue('--chat-width')).toBe('780px');
    fireEvent.pointerUp(divider, { clientX: 2000, pointerId: 1 });
    expect(release).toHaveBeenCalledWith(1);
    expect(saved()).toEqual({ collapsed: false, chatWidth: 780 });

    // 離した後の移動では変わらない
    fireEvent.pointerMove(divider, { clientX: 100, pointerId: 1 });
    expect(root.style.getPropertyValue('--chat-width')).toBe('780px');
  });

  it('左ボタン以外の押下ではドラッグを始めない。中断でもドラッグを終える', () => {
    setWidths(500, 600);
    const { container } = renderLayout();
    const root = container.firstElementChild as HTMLElement;
    const divider = screen.getByRole('separator');
    divider.setPointerCapture = vi.fn();
    divider.releasePointerCapture = vi.fn();
    fireEvent.pointerDown(divider, { clientX: 100, pointerId: 1, button: 2 });
    fireEvent.pointerMove(divider, { clientX: 200, pointerId: 1 });
    expect(root).not.toHaveClass('resized');

    fireEvent.pointerDown(divider, { clientX: 100, pointerId: 2, button: 0 });
    fireEvent.pointerMove(divider, { clientX: 120, pointerId: 2 });
    expect(root.style.getPropertyValue('--chat-width')).toBe('520px');
    fireEvent.pointerCancel(divider, { pointerId: 2 });
    expect(divider.releasePointerCapture).toHaveBeenCalledWith(2);
    fireEvent.pointerMove(divider, { clientX: 300, pointerId: 2 });
    expect(root.style.getPropertyValue('--chat-width')).toBe('520px');
  });

  it('境目にフォーカスして ← → で 16px ずつ変える。他のキーは何もしない', () => {
    setWidths(500, 600);
    const { container } = renderLayout();
    const root = container.firstElementChild as HTMLElement;
    const divider = screen.getByRole('separator');
    fireEvent.keyDown(divider, { key: 'ArrowRight' });
    expect(root.style.getPropertyValue('--chat-width')).toBe('516px');
    expect(saved()).toEqual({ collapsed: false, chatWidth: 516 });
    setWidths(516, 584);
    fireEvent.keyDown(divider, { key: 'ArrowLeft' });
    expect(root.style.getPropertyValue('--chat-width')).toBe('500px');
    setWidths(280, 820);
    fireEvent.keyDown(divider, { key: 'ArrowLeft' });
    expect(root.style.getPropertyValue('--chat-width')).toBe('280px');
    fireEvent.keyDown(divider, { key: 'Enter' });
    expect(root.style.getPropertyValue('--chat-width')).toBe('280px');
  });

  it('← → は既定の操作（スクロール）を止める。他のキーは止めない', () => {
    setWidths(500, 600);
    renderLayout();
    const divider = screen.getByRole('separator');
    expect(fireEvent.keyDown(divider, { key: 'ArrowRight' })).toBe(false);
    expect(fireEvent.keyDown(divider, { key: 'ArrowLeft' })).toBe(false);
    expect(fireEvent.keyDown(divider, { key: 'Tab' })).toBe(true);
  });

  it('保存した幅・たたんだ状態で始まる', () => {
    setWidths(420, 600);
    window.localStorage.setItem(CHAT_LAYOUT_KEY, '{"collapsed":true,"chatWidth":420}');
    const { container, unmount } = renderLayout();
    const root = container.firstElementChild as HTMLElement;
    expect(root).toHaveClass('collapsed');
    expect(screen.getByRole('button', { name: 'チャットを開く' })).toBeInTheDocument();
    // 開いたときに保存した幅になる
    fireEvent.click(screen.getByRole('button', { name: 'チャットを開く' }));
    expect(root).toHaveClass('resized');
    expect(root.style.getPropertyValue('--chat-width')).toBe('420px');
    expect(screen.getByRole('separator')).toHaveAttribute('aria-valuenow', '420');
    unmount();
  });

  it('保存した状態を読む前に既定の状態で上書きしない。開いたときにフォーカスを動かさない', () => {
    setWidths(420, 600);
    window.localStorage.setItem(CHAT_LAYOUT_KEY, '{"collapsed":true,"chatWidth":420}');
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    renderLayout();
    expect(setItem.mock.calls.map(([, value]) => JSON.parse(value))).toEqual([
      { collapsed: true, chatWidth: 420 },
    ]);
    expect(screen.getByRole('button', { name: 'チャットを開く' })).not.toHaveFocus();
    expect(document.body).toHaveFocus();
  });

  it('枠のクラスは状態に合うものだけを付ける', () => {
    setWidths(500, 500);
    const { container } = renderLayout();
    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toBe('screen');
    fireEvent.keyDown(screen.getByRole('separator'), { key: 'ArrowLeft' });
    expect(root.className).toBe('screen resized');
    fireEvent.click(screen.getByRole('button', { name: 'チャットをたたむ' }));
    expect(root.className).toBe('screen collapsed');
  });

  it('枠の幅が変わったら境目の値を測り直す', () => {
    setWidths(500, 500);
    renderLayout();
    const divider = screen.getByRole('separator');
    expect(observers).toHaveLength(1);
    expect(observers[0]?.targets.map((t) => (t as HTMLElement).dataset.pane)).toEqual([
      'chat',
      'preview',
    ]);
    setWidths(300, 700);
    act(() => {
      observers[0]?.callback();
    });
    expect(divider).toHaveAttribute('aria-valuenow', '300');
    expect(divider).toHaveAttribute('aria-valuemax', '680');
  });

  it('保存した幅が収まらない画面では、収まる幅を境目の値にする', () => {
    setWidths(400, 300);
    window.localStorage.setItem(CHAT_LAYOUT_KEY, '{"collapsed":false,"chatWidth":900}');
    renderLayout();
    expect(screen.getByRole('separator')).toHaveAttribute('aria-valuenow', '380');
    expect(screen.getByRole('separator')).toHaveAttribute('aria-valuemax', '380');
  });

  it('使える幅がとても狭いときも、境目の最大はチャットの最小を下回らない', () => {
    setWidths(280, 100);
    renderLayout();
    expect(screen.getByRole('separator')).toHaveAttribute('aria-valuemax', '280');
  });

  it('外したら見張りをやめる', () => {
    setWidths(500, 500);
    const { unmount } = renderLayout();
    unmount();
    expect(observers[0]?.disconnect).toHaveBeenCalledTimes(1);
  });

  it('ResizeObserver の無いブラウザでも、最初に測った値で動く', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    setWidths(450, 550);
    renderLayout();
    expect(screen.getByRole('separator')).toHaveAttribute('aria-valuenow', '450');
    expect(observers).toHaveLength(0);
  });
});
