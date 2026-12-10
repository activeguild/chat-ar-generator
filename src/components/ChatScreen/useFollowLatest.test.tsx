import { fireEvent, render, screen } from '@testing-library/react';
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

beforeEach(() => {
  scroll = stubScrollBox({ scrollHeight: 1000, clientHeight: 300 });
  ({ box, scrollTo } = scroll);
  resize = stubResizeObserver();
  stubMatchMedia(false);
});

afterEach(() => scroll.restore());

function List({ count }: { count: number | null }) {
  const listProps = useFollowLatest<HTMLOListElement>(count);
  if (count === null) return <p>読み込み中</p>;
  return (
    <ol {...listProps} aria-label="会話">
      {Array.from({ length: count }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: テスト用の並びの変わらない項目
        <li key={i}>{i}</li>
      ))}
    </ol>
  );
}

const list = () => screen.getByRole('list', { name: '会話' });

/** ユーザーがホイールでスクロールする（操作の後に位置が変わり、scroll が起きる） */
function wheelTo(top: number) {
  fireEvent.wheel(list());
  box.scrollTop = top;
  fireEvent.scroll(list());
}

/** ユーザーの操作なしにスクロールが起きる（ブラウザが位置を丸めた・なめらかに送っている途中 など） */
function scrolledTo(top: number) {
  box.scrollTop = top;
  fireEvent.scroll(list());
}

/** 項目を足す。足した後の高さは scrollHeight */
function add(rerender: (ui: ReactElement) => void, count: number, scrollHeight: number) {
  box.scrollHeight = scrollHeight;
  rerender(<List count={count} />);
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

    it('ResizeObserver の無い環境でも、開いたら一番下を出し、足された項目に追従する', () => {
      vi.stubGlobal('ResizeObserver', undefined);
      const { rerender, unmount } = render(<List count={30} />);
      expect(box.scrollTop).toBe(1000);
      add(rerender, 31, 1200);
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 1200, behavior: 'smooth' });
      unmount();
    });

    it('会話の欄と各項目（後から足された項目も）を監視し、閉じたら監視をやめる', () => {
      const { rerender, unmount } = render(<List count={2} />);
      add(rerender, 3, 1200);
      expect(resize.observed).toEqual([list(), ...Array.from(list().children)]);
      unmount();
      expect(resize.disconnect).toHaveBeenCalledTimes(1);
    });
  });

  describe('張り付いている間', () => {
    it('会話の欄の大きさが変わったら（保存した幅に戻る・待ち表示で縮む など）、一番下へ瞬時に置き直す', () => {
      render(<List count={30} />);
      box.scrollHeight = 1600;
      resize.fire();
      expect(box.scrollTop).toBe(1600);
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it(`ユーザーが一番下から ${NEAR_BOTTOM_PX}px 以内まで上へ戻しても、張り付いたまま`, () => {
      render(<List count={30} />);
      // 一番下（700）からちょうど 80px 上
      wheelTo(620);
      box.scrollHeight = 1200;
      resize.fire();
      expect(box.scrollTop).toBe(1200);
    });

    it('ユーザーの操作が無いスクロール（たたんで位置が一番上に戻る など）では、張り付きは外れない', () => {
      render(<List count={30} />);
      scrolledTo(0);
      resize.fire();
      expect(box.scrollTop).toBe(1000);
    });

    it('項目が足されたら、一番下までなめらかに送る', () => {
      const { rerender } = render(<List count={2} />);
      add(rerender, 3, 1200);
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 1200, behavior: 'smooth' });
    });

    it('なめらかに送っている途中に中身が伸びたら、新しい一番下まで送り続ける', () => {
      const { rerender } = render(<List count={2} />);
      add(rerender, 3, 1200);
      // 送っている途中（ユーザーの操作ではない）。送り先に届く前に、足したカードが描画されて伸びた
      scrolledTo(600);
      box.scrollHeight = 1500;
      resize.fire();
      expect(scrollTo).toHaveBeenLastCalledWith({ top: 1500, behavior: 'smooth' });
      expect(box.scrollTop).toBe(600);
    });

    it('送り終えた後に中身が伸びたら、瞬時に置き直す', () => {
      const { rerender } = render(<List count={2} />);
      add(rerender, 3, 1200);
      // 一番下（1200 - 300）に着いた
      scrolledTo(900);
      box.scrollHeight = 1500;
      resize.fire();
      expect(box.scrollTop).toBe(1500);
      expect(scrollTo).toHaveBeenCalledTimes(1);
    });

    it('送っている途中に次の項目が足されても、張り付いたまま追従する', () => {
      const { rerender } = render(<List count={2} />);
      add(rerender, 3, 1500);
      // 送っている途中で、一番下まで 600px ある
      scrolledTo(600);
      add(rerender, 4, 1800);
      expect(scrollTo).toHaveBeenLastCalledWith({ top: 1800, behavior: 'smooth' });
      expect(scrollTo).toHaveBeenCalledTimes(2);
    });

    it('動きを減らす設定のときは、項目が足されてもなめらかにせず送る', () => {
      const media = stubMatchMedia(true);
      const { rerender } = render(<List count={2} />);
      add(rerender, 3, 1000);
      expect(media.matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)');
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 1000, behavior: 'auto' });
      // なめらかに送っていないので、その後に伸びたら瞬時に置き直す
      box.scrollHeight = 1300;
      resize.fire();
      expect(box.scrollTop).toBe(1300);
    });

    it('matchMedia の無い環境では、なめらかに送る', () => {
      vi.stubGlobal('matchMedia', undefined);
      const { rerender } = render(<List count={2} />);
      add(rerender, 3, 1000);
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 1000, behavior: 'smooth' });
    });
  });

  describe('ユーザーが上へ戻して張り付きが外れている間', () => {
    it.each([
      ['ホイール', (el: HTMLElement) => fireEvent.wheel(el)],
      ['タッチ', (el: HTMLElement) => fireEvent.touchMove(el)],
      ['キー', (el: HTMLElement) => fireEvent.keyDown(el, { key: 'PageUp' })],
      ['スクロールバー', (el: HTMLElement) => fireEvent.pointerDown(el)],
    ])(
      `%s で一番下から ${NEAR_BOTTOM_PX + 1}px 上へ戻したら外れ、項目が足されても動かさない`,
      (_, input) => {
        const { rerender } = render(<List count={30} />);
        input(list());
        // 一番下（700）から 81px 上
        scrolledTo(619);
        add(rerender, 31, 1200);
        expect(scrollTo).not.toHaveBeenCalled();
        expect(box.scrollTop).toBe(619);
      },
    );

    it('会話の欄の大きさや中身が変わっても動かさない', () => {
      render(<List count={30} />);
      wheelTo(200);
      box.scrollHeight = 1600;
      resize.fire();
      expect(box.scrollTop).toBe(200);
    });

    it('なめらかに送っている途中にユーザーが上へ戻したら外れる', () => {
      const { rerender } = render(<List count={2} />);
      add(rerender, 3, 1500);
      scrolledTo(900);
      wheelTo(400);
      add(rerender, 4, 1800);
      box.scrollHeight = 2000;
      resize.fire();
      expect(scrollTo).toHaveBeenCalledTimes(1);
      expect(box.scrollTop).toBe(400);
    });

    it('自分で一番下付近まで戻ったら張り付き直し、次の項目に追従する', () => {
      const { rerender } = render(<List count={30} />);
      wheelTo(200);
      wheelTo(650);
      add(rerender, 31, 1200);
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 1200, behavior: 'smooth' });
    });

    it('操作の後のスクロールでも、一番下付近でなければ張り付き直さない', () => {
      const { rerender } = render(<List count={30} />);
      wheelTo(200);
      // 操作なしに位置が変わった（中身が縮んで丸められた など）が、まだ一番下から遠い
      scrolledTo(300);
      add(rerender, 31, 1200);
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it('項目数が変わらない更新ではスクロールしない', () => {
      const { rerender } = render(<List count={30} />);
      wheelTo(200);
      rerender(<List count={30} />);
      expect(scrollTo).not.toHaveBeenCalled();
      expect(box.scrollTop).toBe(200);
    });
  });

  describe('たたんでいたチャットを開いたとき', () => {
    it('張り付きが外れていても、隠れていた会話の欄が見えたら一番下を瞬時に出し、張り付き直す', () => {
      const { rerender } = render(<List count={30} />);
      wheelTo(200);
      box.clientHeight = 0;
      resize.fire();
      box.scrollTop = 0;
      box.clientHeight = 300;
      resize.fire();
      expect(box.scrollTop).toBe(1000);
      expect(scrollTo).not.toHaveBeenCalled();
      add(rerender, 31, 1200);
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 1200, behavior: 'smooth' });
    });

    it('たたんだ状態で開いたプロジェクトも、チャットを開いたら一番下を出す', () => {
      box.clientHeight = 0;
      render(<List count={30} />);
      box.scrollTop = 0;
      box.clientHeight = 300;
      resize.fire();
      expect(box.scrollTop).toBe(1000);
    });
  });
});
