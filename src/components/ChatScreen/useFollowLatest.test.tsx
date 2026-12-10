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

/** 会話の欄の位置が変わり、scroll が起きる（ユーザーの操作・なめらかに送っている途中・ブラウザが位置を丸めた など） */
function scrolledTo(top: number) {
  box.scrollTop = top;
  fireEvent.scroll(list());
}

/** チャットをたたむ（SplitLayout が hidden にし、会話の欄の箱が無くなる） */
function collapse() {
  box.hidden = true;
  box.clientHeight = 0;
  resize.fire();
}

/** たたんでいたチャットを開く */
function expand() {
  box.hidden = false;
  box.clientHeight = 300;
  resize.fire();
}

/** 項目を足す。足した後の高さは scrollHeight */
function add(rerender: (ui: ReactElement) => void, count: number, scrollHeight: number) {
  box.scrollHeight = scrollHeight;
  rerender(<List count={count} />);
}

describe('useFollowLatest', () => {
  // 欄の高さ 300・中身 1000 のとき、一番下は 700
  describe('開いたとき', () => {
    it('アニメーションせずに一番下を出す', () => {
      render(<List count={30} />);
      expect(box.scrollTop).toBe(700);
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it('読み込み中（会話の欄が無い）の間は何もせず、出たときに一番下を出す', () => {
      const { rerender } = render(<List count={null} />);
      expect(box.scrollTop).toBe(0);
      rerender(<List count={2} />);
      expect(box.scrollTop).toBe(700);
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it('ResizeObserver の無い環境でも、開いたら一番下を出し、足された項目に追従する', () => {
      vi.stubGlobal('ResizeObserver', undefined);
      const { rerender, unmount } = render(<List count={30} />);
      expect(box.scrollTop).toBe(700);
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
      expect(box.scrollTop).toBe(1300);
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it(`一番下から ${NEAR_BOTTOM_PX}px 以内まで上へ戻っても、張り付いたまま`, () => {
      render(<List count={30} />);
      // 一番下（700）からちょうど 80px 上
      scrolledTo(620);
      box.scrollHeight = 1200;
      resize.fire();
      expect(box.scrollTop).toBe(900);
    });

    it('会話の欄が広がって、ブラウザが位置を上へ丸めても、一番下にいるので外れない', () => {
      const { rerender } = render(<List count={30} />);
      // 欄が 300 から 600 に広がり、一番下が 700 から 400 になった
      box.clientHeight = 600;
      scrolledTo(400);
      add(rerender, 31, 1200);
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 1200, behavior: 'smooth' });
    });

    it('項目が足されたら、一番下までなめらかに送る', () => {
      const { rerender } = render(<List count={2} />);
      add(rerender, 3, 1200);
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 1200, behavior: 'smooth' });
    });

    it('なめらかに送っている途中に中身が伸びたら、新しい一番下まで送り続ける', () => {
      const { rerender } = render(<List count={2} />);
      add(rerender, 3, 1200);
      // 送っている途中。送り先（900）に届く前に、足したカードが描画されて伸びた
      scrolledTo(800);
      box.scrollHeight = 1500;
      resize.fire();
      expect(scrollTo).toHaveBeenLastCalledWith({ top: 1500, behavior: 'smooth' });
      expect(box.scrollTop).toBe(800);
    });

    it('送り終えた後に中身が伸びたら、瞬時に置き直す', () => {
      const { rerender } = render(<List count={2} />);
      add(rerender, 3, 1200);
      // 一番下（1200 - 300）に着いた
      scrolledTo(900);
      box.scrollHeight = 1500;
      resize.fire();
      expect(box.scrollTop).toBe(1200);
      expect(scrollTo).toHaveBeenCalledTimes(1);
    });

    it(`なめらかに送っている途中に ${NEAR_BOTTOM_PX}px 以内だけ上へ戻したら、張り付いたまま、その後の変化は瞬時に置き直す`, () => {
      const { rerender } = render(<List count={2} />);
      add(rerender, 3, 1200);
      scrolledTo(880);
      // 上へ戻すと、ブラウザはなめらかな送りをやめる。一番下（900）から 50px 上
      scrolledTo(850);
      box.scrollHeight = 1500;
      resize.fire();
      expect(box.scrollTop).toBe(1200);
      expect(scrollTo).toHaveBeenCalledTimes(1);
    });

    it('なめらかに送っている途中にユーザーが下向きに止めて送りが終わったら、その後の変化は瞬時に置き直す', () => {
      const { rerender } = render(<List count={2} />);
      add(rerender, 3, 1200);
      // 一番下（900）の 60px 手前で、トラックパッドの下向きの操作で送りが止まった
      scrolledTo(840);
      fireEvent(list(), new Event('scrollend'));
      box.scrollHeight = 1500;
      resize.fire();
      expect(box.scrollTop).toBe(1200);
      expect(scrollTo).toHaveBeenCalledTimes(1);
    });

    it.each([
      [1, '送り終えたとみなし、瞬時に置き直す'],
      [2, 'まだ送っている途中とみなし、なめらかに送り直す'],
    ])('一番下まで %ipx のところで scroll が来たら、その後の変化では%s', (rest) => {
      const { rerender } = render(<List count={2} />);
      add(rerender, 3, 1200);
      scrolledTo(900 - rest);
      box.scrollHeight = 1500;
      resize.fire();
      if (rest === 1) {
        expect(box.scrollTop).toBe(1200);
        expect(scrollTo).toHaveBeenCalledTimes(1);
      } else {
        expect(scrollTo).toHaveBeenLastCalledWith({ top: 1500, behavior: 'smooth' });
      }
    });

    it.each([
      [1, '動く先が無いとみなし、その後の変化では瞬時に置き直す', false],
      [2, 'なめらかに送り始め、その後の変化でもなめらかに送り直す', true],
    ])('項目が足されたときに一番下まで %ipx なら、%s', (rest, _, animates) => {
      // 足した後の中身 1000 + rest、欄 300、位置 700（一番下まで rest）
      const { rerender } = render(<List count={2} />);
      add(rerender, 3, 1000 + rest);
      box.scrollHeight = 1400;
      resize.fire();
      if (animates) {
        expect(scrollTo).toHaveBeenLastCalledWith({ top: 1400, behavior: 'smooth' });
      } else {
        expect(box.scrollTop).toBe(1100);
        expect(scrollTo).toHaveBeenCalledTimes(1);
      }
    });

    it('送っている途中に次の項目が足されても、張り付いたまま追従する', () => {
      const { rerender } = render(<List count={2} />);
      add(rerender, 3, 1500);
      // 送っている途中で、一番下まで 300px ある
      scrolledTo(900);
      add(rerender, 4, 1800);
      expect(scrollTo).toHaveBeenLastCalledWith({ top: 1800, behavior: 'smooth' });
      expect(scrollTo).toHaveBeenCalledTimes(2);
    });

    it('会話が欄に収まっている間に項目が足されたら（スクロールは起きない）、その後の大きさの変化では瞬時に置き直す', () => {
      box.scrollHeight = 300;
      const { rerender } = render(<List count={1} />);
      add(rerender, 2, 300);
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 300, behavior: 'smooth' });
      box.scrollHeight = 800;
      resize.fire();
      expect(box.scrollTop).toBe(500);
      expect(scrollTo).toHaveBeenCalledTimes(1);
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
      expect(box.scrollTop).toBe(1000);
    });

    it('matchMedia の無い環境では、なめらかに送る', () => {
      vi.stubGlobal('matchMedia', undefined);
      const { rerender } = render(<List count={2} />);
      add(rerender, 3, 1000);
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 1000, behavior: 'smooth' });
    });
  });

  describe('上へスクロールして張り付きが外れている間', () => {
    it.each([
      ['ホイール', (el: HTMLElement) => fireEvent.wheel(el)],
      ['タッチ', (el: HTMLElement) => fireEvent.touchMove(el)],
      ['会話の欄でのキー', (el: HTMLElement) => fireEvent.keyDown(el, { key: 'PageUp' })],
      ['スクロールバー', (el: HTMLElement) => fireEvent.pointerDown(el)],
      // 欄の外にフォーカスがあるままのキー・フォーカスの移動・ページ内検索では、欄に操作のイベントが届かない
      ['欄に届かない操作', () => undefined],
    ])(
      `%s で一番下から ${NEAR_BOTTOM_PX + 1}px 上へ戻ったら外れ、項目が足されても動かさない`,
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

    it('上へ戻した scroll が届く前に項目が足されても（同じフレーム）、動かさない', () => {
      const { rerender } = render(<List count={30} />);
      // 位置は変わったが、scroll はまだ届いていない
      box.scrollTop = 200;
      add(rerender, 31, 1200);
      expect(scrollTo).not.toHaveBeenCalled();
      expect(box.scrollTop).toBe(200);
      // 遅れて届いた scroll でも、その後の項目でも動かさない
      fireEvent.scroll(list());
      add(rerender, 32, 1400);
      expect(scrollTo).not.toHaveBeenCalled();
      expect(box.scrollTop).toBe(200);
    });

    it(`${NEAR_BOTTOM_PX}px 以内だけ上へ戻した scroll が届く前に項目が足されたら、追従する`, () => {
      const { rerender } = render(<List count={30} />);
      // 一番下（700）からちょうど 80px 上。足された項目の分は数えない
      box.scrollTop = 620;
      add(rerender, 31, 1200);
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 1200, behavior: 'smooth' });
      // 遅れて届いた scroll（位置は 620 のまま）で外れず、次の項目にも追従する
      fireEvent.scroll(list());
      add(rerender, 32, 1400);
      expect(scrollTo).toHaveBeenLastCalledWith({ top: 1400, behavior: 'smooth' });
    });

    it('一番下から 50px 上にいて、さらに 40px 上へ戻した scroll が届く前に項目が足されたら、動かさない', () => {
      const { rerender } = render(<List count={30} />);
      scrolledTo(650);
      box.scrollTop = 610;
      add(rerender, 31, 1200);
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it(`${NEAR_BOTTOM_PX + 1}px 上へ戻した scroll が届く前に項目が足されたら、動かさない`, () => {
      const { rerender } = render(<List count={30} />);
      box.scrollTop = 619;
      add(rerender, 31, 1200);
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it('会話の欄の大きさや中身が変わっても動かさない', () => {
      render(<List count={30} />);
      scrolledTo(200);
      box.scrollHeight = 1600;
      resize.fire();
      expect(box.scrollTop).toBe(200);
    });

    it('なめらかに送っている途中に上へ戻したら外れる', () => {
      const { rerender } = render(<List count={2} />);
      add(rerender, 3, 1500);
      scrolledTo(900);
      scrolledTo(400);
      add(rerender, 4, 1800);
      box.scrollHeight = 2000;
      resize.fire();
      expect(scrollTo).toHaveBeenCalledTimes(1);
      expect(box.scrollTop).toBe(400);
    });

    it(`下へスクロールして一番下から ${NEAR_BOTTOM_PX}px 以内に来たら張り付き直し、次の項目に追従する`, () => {
      const { rerender } = render(<List count={30} />);
      scrolledTo(200);
      scrolledTo(620);
      add(rerender, 31, 1200);
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 1200, behavior: 'smooth' });
    });

    it(`下へスクロールしても、一番下から ${NEAR_BOTTOM_PX}px より上なら張り付き直さない`, () => {
      const { rerender } = render(<List count={30} />);
      scrolledTo(200);
      scrolledTo(619);
      add(rerender, 31, 1200);
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it('会話の欄が広がって、位置が上へ丸められて一番下に来ても、張り付き直さない', () => {
      const { rerender } = render(<List count={30} />);
      // 一番下から 100px 上
      scrolledTo(600);
      // 欄が 300 から 500 に広がり、一番下が 500 になった
      box.clientHeight = 500;
      scrolledTo(500);
      add(rerender, 31, 1200);
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it('位置が変わらない scroll（横のスクロール など）では、一番下付近になっていても張り付き直さない', () => {
      const { rerender } = render(<List count={30} />);
      // 一番下から 100px 上
      scrolledTo(600);
      // 待ち表示が消えて欄が 60px 広がり、一番下まで 40px になった（位置は変わらない）
      box.clientHeight = 360;
      scrolledTo(600);
      add(rerender, 31, 1200);
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it('項目数が変わらない更新ではスクロールしない', () => {
      const { rerender } = render(<List count={30} />);
      scrolledTo(200);
      rerender(<List count={30} />);
      expect(scrollTo).not.toHaveBeenCalled();
      expect(box.scrollTop).toBe(200);
    });
  });

  describe('たたんでいたチャットを開いたとき', () => {
    it.each([
      ['張り付きが外れていても', 200],
      ['張り付いていて、たたんだときに位置が一番上に戻っても', 700],
    ])('%s、隠れていた会話の欄が見えたら一番下を瞬時に出し、張り付き直す', (_, top) => {
      const { rerender } = render(<List count={30} />);
      scrolledTo(top);
      collapse();
      scrolledTo(0);
      expand();
      expect(box.scrollTop).toBe(700);
      expect(scrollTo).not.toHaveBeenCalled();
      add(rerender, 31, 1200);
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 1200, behavior: 'smooth' });
    });

    it('開き直して一番下を出した後は、そこから 80px 以内の上向きを、届く前に項目が足されても追従する', () => {
      const { rerender } = render(<List count={30} />);
      // 一番下から 500px 上で外れてからたたむ
      scrolledTo(200);
      collapse();
      expand();
      box.scrollTop = 690;
      add(rerender, 31, 1200);
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 1200, behavior: 'smooth' });
    });

    it('たたんだ状態で開いたプロジェクトも、チャットを開いたら一番下を出す', () => {
      box.hidden = true;
      box.clientHeight = 0;
      render(<List count={30} />);
      expand();
      expect(box.scrollTop).toBe(700);
    });

    it('たたんでいなくても、ウィンドウが低くて欄の高さが 0 まで潰れたときは、広がっても張り付き直さない', () => {
      const { rerender } = render(<List count={30} />);
      scrolledTo(200);
      box.clientHeight = 0;
      resize.fire();
      box.clientHeight = 300;
      resize.fire();
      expect(box.scrollTop).toBe(200);
      add(rerender, 31, 1200);
      expect(scrollTo).not.toHaveBeenCalled();
    });
  });
});
