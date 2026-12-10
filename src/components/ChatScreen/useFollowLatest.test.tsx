import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubMatchMedia } from '../../../test/matchMedia';
import { stubResizeObserver } from '../../../test/resizeObserver';
import { stubScrollBox } from '../../../test/scrollBox';
import { NEAR_BOTTOM_PX, useFollowLatest } from './useFollowLatest';

let scroll: ReturnType<typeof stubScrollBox>;
let box: ReturnType<typeof stubScrollBox>['box'];
let scrollTo: ReturnType<typeof stubScrollBox>['scrollTo'];
let resize: ReturnType<typeof stubResizeObserver>;
let api: ReturnType<typeof useFollowLatest<HTMLOListElement>>;

beforeEach(() => {
  scroll = stubScrollBox({ scrollHeight: 1000, clientHeight: 300 });
  ({ box, scrollTo } = scroll);
  resize = stubResizeObserver();
  stubMatchMedia(false);
});

afterEach(() => scroll.restore());

function List({ count }: { count: number | null }) {
  api = useFollowLatest<HTMLOListElement>(count);
  if (count === null) return <p>読み込み中</p>;
  return (
    <ol ref={api.ref} onScroll={api.onScroll} aria-label="会話">
      {Array.from({ length: count }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: テスト用の並びの変わらない項目
        <li key={i}>{i}</li>
      ))}
    </ol>
  );
}

/** ユーザーのスクロールを起こす（位置を変えてから scroll を送る） */
function userScrollTo(top: number) {
  box.scrollTop = top;
  fireEvent.scroll(screen.getByRole('list', { name: '会話' }));
}

/** 画面と同じく、更新の直前に位置を測ってから項目を足す。足した後の高さは scrollHeight */
function add(rerender: (ui: ReactElement) => void, count: number, scrollHeight: number) {
  api.snapshot();
  box.scrollHeight = scrollHeight;
  rerender(<List count={count} />);
}

/** 開いて一番下に置いた後、上へスクロールして「開いた直後」を終える */
function openThenScrollUp(top: number) {
  const view = render(<List count={30} />);
  userScrollTo(top);
  return view;
}

describe('useFollowLatest', () => {
  describe('開いたとき', () => {
    it('アニメーションせずに一番下を出す', () => {
      render(<List count={30} />);
      expect(box.scrollTop).toBe(1000);
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it('読み込み中（会話の欄が無い）の間は何もせず、出たときに一番下を出す', () => {
      const { rerender } = render(<List count={null} />);
      expect(box.scrollTop).toBe(0);
      rerender(<List count={2} />);
      expect(box.scrollTop).toBe(1000);
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it('上へスクロールする前は、会話の欄の大きさが変わっても一番下に置き直す', () => {
      render(<List count={30} />);
      // 保存したチャットの幅に戻って折り返しが増えた
      box.scrollHeight = 1600;
      resize.fire();
      expect(box.scrollTop).toBe(1600);
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it('広がって一番下の位置が上がった（scrollTop が戻された）だけでは、開いた直後を終えない', () => {
      render(<List count={30} />);
      box.scrollHeight = 800;
      // ブラウザが scrollTop を収まる位置（800 - 300）に戻し、scroll が起きる
      userScrollTo(500);
      box.scrollHeight = 1200;
      resize.fire();
      expect(box.scrollTop).toBe(1200);
    });

    it('上へスクロールした後は、大きさが変わっても置き直さない', () => {
      openThenScrollUp(200);
      box.scrollHeight = 1600;
      resize.fire();
      expect(box.scrollTop).toBe(200);
    });

    it('項目が足された後は、大きさが変わっても置き直さない', () => {
      const { rerender } = render(<List count={30} />);
      add(rerender, 31, 1000);
      box.scrollTop = 200;
      resize.fire();
      expect(box.scrollTop).toBe(200);
    });

    it('ResizeObserver の無い環境でも、開いたら一番下を出す', () => {
      vi.stubGlobal('ResizeObserver', undefined);
      const { unmount } = render(<List count={30} />);
      expect(box.scrollTop).toBe(1000);
      unmount();
    });

    it('会話の欄の外枠が変わらず、開いたときにある項目の中身だけが伸びたときも置き直す', () => {
      render(<List count={30} />);
      // 最後の項目の画像やカードの描画が遅れて、中身だけが伸びた
      box.scrollHeight = 1200;
      resize.fire();
      expect(box.scrollTop).toBe(1200);
    });

    it('会話の欄と、開いたときにある項目を監視し、閉じたら監視をやめる', () => {
      const { unmount } = render(<List count={30} />);
      const list = screen.getByRole('list', { name: '会話' });
      expect(resize.observed).toEqual([list, ...Array.from(list.children)]);
      unmount();
      expect(resize.disconnect).toHaveBeenCalledTimes(1);
    });
  });

  describe('たたんでいたチャットを開いたとき', () => {
    it('隠れていた会話の欄が見えたら、一番下を瞬時に出す', () => {
      openThenScrollUp(200);
      box.clientHeight = 0;
      resize.fire();
      // 隠れている間に位置が一番上に戻る
      box.scrollTop = 0;
      box.clientHeight = 300;
      resize.fire();
      expect(box.scrollTop).toBe(1000);
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it('たたんだ状態で開いたプロジェクトも、チャットを開いたら一番下を出す', () => {
      box.clientHeight = 0;
      render(<List count={30} />);
      userScrollTo(0);
      box.clientHeight = 300;
      resize.fire();
      expect(box.scrollTop).toBe(1000);
    });
  });

  describe('項目が足されたとき', () => {
    it('一番下を見ていたら、一番下までなめらかに送る', () => {
      const { rerender } = render(<List count={2} />);
      add(rerender, 3, 1200);
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 1200, behavior: 'smooth' });
    });

    it(`足される直前に一番下から ${NEAR_BOTTOM_PX}px 以内なら追従し、それより上なら動かさない`, () => {
      const { rerender } = openThenScrollUp(200);
      // 残り = 1000 - 300 - 620 = 80（ちょうど）。スクロールの記録ではなく、測った時点の位置で決まる
      box.scrollTop = 620;
      add(rerender, 31, 1000);
      expect(scrollTo).toHaveBeenCalledTimes(1);
      // 一番下（700）に着いた後、上へ戻して残り 81 にする
      userScrollTo(700);
      userScrollTo(619);
      add(rerender, 32, 1000);
      expect(scrollTo).toHaveBeenCalledTimes(1);
    });

    it('スクロールしていなくても、狭めて一番下まで 300px 残っていたら動かさない', () => {
      const { rerender } = render(<List count={30} />);
      // 一番下（700）にいたが、折り返しが増えて scrollHeight が 1300 になった
      box.scrollHeight = 1300;
      box.scrollTop = 700;
      add(rerender, 31, 1400);
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it('上を読んでいたら動かさない', () => {
      const { rerender } = openThenScrollUp(200);
      add(rerender, 31, 1200);
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it('項目数が変わらない更新ではスクロールしない', () => {
      const { rerender } = render(<List count={2} />);
      add(rerender, 2, 1000);
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it('なめらかに送っている途中に次が足されたら、送り先にいるとみなして追従する', () => {
      const { rerender } = render(<List count={2} />);
      add(rerender, 3, 1500);
      // 送り先は 1500 - 300 = 1200。まだ途中（1100）
      userScrollTo(1100);
      add(rerender, 4, 1800);
      expect(scrollTo).toHaveBeenLastCalledWith({ top: 1800, behavior: 'smooth' });
      expect(scrollTo).toHaveBeenCalledTimes(2);
    });

    it('送っている途中でユーザーが上へ戻したら、送り先にいるとはみなさない', () => {
      const { rerender } = render(<List count={2} />);
      add(rerender, 3, 1500);
      userScrollTo(1100);
      userScrollTo(400);
      add(rerender, 4, 1800);
      expect(scrollTo).toHaveBeenCalledTimes(1);
    });

    it('送っている途中に会話の欄が広がり、送り先まで届かずに止まったら、送り先を忘れる', () => {
      const { rerender } = render(<List count={2} />);
      add(rerender, 3, 1500);
      // 送り先は 1200。「考えています…」が消えて会話の欄が 350px に広がり、一番下は 1150 になった
      box.clientHeight = 350;
      userScrollTo(1150);
      // 狭めて折り返しが増え、実際は一番下まで 100px（1600 - 350 - 1150）残っている
      box.scrollHeight = 1600;
      add(rerender, 4, 1700);
      expect(scrollTo).toHaveBeenCalledTimes(1);
    });

    it('送り先に着いた後は、その時の位置で測る', () => {
      const { rerender } = render(<List count={2} />);
      add(rerender, 3, 1500);
      userScrollTo(1200);
      // 着いた後に、スクロールの記録なしで上にいる（測るのは実際の位置）
      box.scrollTop = 200;
      add(rerender, 4, 1800);
      expect(scrollTo).toHaveBeenCalledTimes(1);
    });

    it('動きを減らす設定のときは、なめらかにせず送る', () => {
      const media = stubMatchMedia(true);
      const { rerender } = render(<List count={2} />);
      add(rerender, 3, 1000);
      expect(media.matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)');
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 1000, behavior: 'auto' });
    });

    it('matchMedia の無い環境では、なめらかに送る', () => {
      vi.stubGlobal('matchMedia', undefined);
      const { rerender } = render(<List count={2} />);
      add(rerender, 3, 1000);
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 1000, behavior: 'smooth' });
    });
  });

  describe('自分の操作で足されたとき', () => {
    it('操作を始めた時点で一番下付近なら、その後に会話の欄が縮んでいても追従する', () => {
      const { rerender } = openThenScrollUp(650);
      act(() => api.hold());
      // 「考えています…」が出て会話の欄が縮み、残りが 50 → 100 になった
      box.clientHeight = 250;
      add(rerender, 31, 1200);
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 1200, behavior: 'smooth' });
    });

    it('操作を始めた時点で上を読んでいたら、その後に一番下付近になっていても動かさない', () => {
      const { rerender } = openThenScrollUp(200);
      act(() => api.hold());
      box.scrollTop = 700;
      add(rerender, 31, 1200);
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it('操作を始めた時点で一番下付近でも、待っている間に自分で上へ戻したら追従しない', () => {
      const { rerender } = openThenScrollUp(650);
      act(() => api.hold());
      userScrollTo(200);
      add(rerender, 31, 1200);
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it('待っている間の上向きのスクロールが一番下から 80px 以内なら、追従を続ける', () => {
      const { rerender } = render(<List count={30} />);
      act(() => api.hold());
      // 一番下（700）から 80px 上（ちょうど）
      userScrollTo(620);
      add(rerender, 31, 1200);
      expect(scrollTo).toHaveBeenCalledTimes(1);
    });

    it('操作が終わった後は、足される直前の位置で測る', () => {
      const { rerender } = openThenScrollUp(200);
      act(() => {
        api.hold();
        api.release();
      });
      box.scrollTop = 700;
      add(rerender, 31, 1200);
      expect(scrollTo).toHaveBeenCalledTimes(1);
    });

    it('会話の欄が出る前に始めた操作（作った直後の開始）は、足された項目に追従する', () => {
      const { rerender } = render(<List count={null} />);
      act(() => api.hold());
      rerender(<List count={0} />);
      box.scrollTop = 0;
      add(rerender, 2, 1200);
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 1200, behavior: 'smooth' });
    });

    it('会話の欄が出る前に測っても、開いたら一番下を出す', () => {
      const { rerender } = render(<List count={null} />);
      api.snapshot();
      rerender(<List count={2} />);
      expect(box.scrollTop).toBe(1000);
    });
  });
});
