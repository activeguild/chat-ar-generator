import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubMatchMedia } from '../../../test/matchMedia';
import { stubResizeObserver } from '../../../test/resizeObserver';
import { stubItemRects, stubScrollBox } from '../../../test/scrollBox';
import { useRevealLatest } from './useRevealLatest';

// 項目はどれも高さ ITEM。n 番目（0 始まり）の項目の先頭は、中身の上から n * ITEM（jsdom にはレイアウトが無い）
const ITEM = 100;

let scroll: ReturnType<typeof stubScrollBox>;
let box: ReturnType<typeof stubScrollBox>['box'];
let scrollTo: ReturnType<typeof stubScrollBox>['scrollTo'];
let resize: ReturnType<typeof stubResizeObserver>;

beforeEach(() => {
  scroll = stubScrollBox({ scrollHeight: 1000, clientHeight: 300 });
  ({ box, scrollTo } = scroll);
  resize = stubResizeObserver();
  stubMatchMedia(false);
  stubItemRects(box, ITEM);
});

afterEach(() => scroll.restore());

/** mine は各項目が自分の発言か。null は読み込み中（会話の欄が無い） */
function List({ mine }: { mine: readonly boolean[] | null }) {
  const ref = useRevealLatest<HTMLOListElement>(mine);
  if (mine === null) return <p>読み込み中</p>;
  return (
    <ol ref={ref} aria-label="会話">
      {mine.map((m, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: テスト用の並びの変わらない項目
        <li key={i}>{m ? '自分' : 'AI'}</li>
      ))}
    </ol>
  );
}

/** AI の発言を n 項目 */
const ai = (n: number) => Array.from({ length: n }, () => false);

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

describe('useRevealLatest', () => {
  // 欄の高さ 300。10 項目（中身 1000）なら最後の項目の先頭は 900 だが、一番下の 700 で止まる
  describe('開いたとき', () => {
    it('最後の項目の先頭へ、アニメーションせずに送る（送り先が一番下より下なら一番下）', () => {
      render(<List mine={ai(10)} />);
      expect(box.scrollTop).toBe(700);
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it('最後の項目が欄より長いときは、一番下ではなく最後の項目の先頭を出す', () => {
      // 最後の項目（9 番目、先頭 900）の下に 800 続く
      box.scrollHeight = 1800;
      render(<List mine={ai(10)} />);
      expect(box.scrollTop).toBe(900);
    });

    it('会話が 0 項目なら何もしない', () => {
      render(<List mine={[]} />);
      expect(box.scrollTop).toBe(0);
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it('読み込み中（会話の欄が無い）の間は何もせず、出たときに最後の項目の先頭を出す', () => {
      box.scrollHeight = 1800;
      const { rerender } = render(<List mine={null} />);
      expect(box.scrollTop).toBe(0);
      rerender(<List mine={ai(10)} />);
      expect(box.scrollTop).toBe(900);
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it('会話の欄が一度消えてまた出たら、開いたときと同じく最後の項目の先頭を瞬時に出す', () => {
      box.scrollHeight = 1800;
      const { rerender } = render(<List mine={ai(10)} />);
      box.scrollTop = 0;
      rerender(<List mine={null} />);
      rerender(<List mine={ai(5)} />);
      expect(box.scrollTop).toBe(400);
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it('会話が 0 項目に減っても、その後の大きさの変化・スクロールで例外にならない', () => {
      const { rerender } = render(<List mine={ai(10)} />);
      rerender(<List mine={[]} />);
      box.scrollHeight = 300;
      resize.fire();
      fireEvent.scroll(screen.getByRole('list', { name: '会話' }));
      expect(box.scrollTop).toBe(700);
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it('項目が減っていたら（別の会話に変わった）、開いたときと同じく最後の項目の先頭を瞬時に出す', () => {
      box.scrollHeight = 1800;
      const { rerender } = render(<List mine={ai(10)} />);
      rerender(<List mine={ai(5)} />);
      expect(box.scrollTop).toBe(400);
      expect(scrollTo).not.toHaveBeenCalled();
    });
  });

  describe('項目が足されたとき', () => {
    it('足された最初の AI 側の項目の先頭へ、なめらかに 1 回だけ送る（自分の発言は飛ばす）', () => {
      box.scrollHeight = 1800;
      const { rerender } = render(<List mine={ai(5)} />);
      // 自分の発言（5）と AI の返答 2 項目（6・7）
      rerender(<List mine={[...ai(5), true, false, false]} />);
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 600, behavior: 'smooth' });
      expect(scrollTo.mock.contexts[0]).toBe(screen.getByRole('list', { name: '会話' }));
    });

    it('上を読んでいても送る', () => {
      box.scrollHeight = 1800;
      const { rerender } = render(<List mine={ai(5)} />);
      box.scrollTop = 0;
      rerender(<List mine={ai(6)} />);
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 500, behavior: 'smooth' });
    });

    it('足された項目がすべて自分の発言なら、その最初の項目の先頭へ送る', () => {
      box.scrollHeight = 1800;
      const { rerender } = render(<List mine={ai(5)} />);
      rerender(<List mine={[...ai(5), true, true]} />);
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 500, behavior: 'smooth' });
    });

    it('前からある自分の発言は AI 側の項目を探す範囲に入れない', () => {
      box.scrollHeight = 1800;
      const { rerender } = render(<List mine={[false, true]} />);
      rerender(<List mine={[false, true, false]} />);
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 200, behavior: 'smooth' });
    });

    it('会話が 0 項目から最初の発言が足されたら、その先頭へ送る', () => {
      const { rerender } = render(<List mine={[]} />);
      rerender(<List mine={ai(1)} />);
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 0, behavior: 'smooth' });
    });

    it('動きを減らす設定では、なめらかにせず送る', () => {
      stubMatchMedia(true);
      box.scrollHeight = 1800;
      const { rerender } = render(<List mine={ai(5)} />);
      rerender(<List mine={ai(6)} />);
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 500, behavior: 'auto' });
    });

    it('送っている途中にまた足されたら、新しく足された分の先頭へ送り直す', () => {
      box.scrollHeight = 1800;
      const { rerender } = render(<List mine={ai(5)} />);
      rerender(<List mine={ai(6)} />);
      // 途中（500 へ向かって 450 まで来た）
      box.scrollTop = 450;
      rerender(<List mine={ai(7)} />);
      expect(scrollTo).toHaveBeenLastCalledWith({ top: 600, behavior: 'smooth' });
      expect(scrollTo).toHaveBeenCalledTimes(2);
    });

    it('項目の数が変わらない描画し直しでは動かさない', () => {
      box.scrollHeight = 1800;
      const { rerender } = render(<List mine={ai(5)} />);
      box.scrollTop = 100;
      rerender(<List mine={ai(5)} />);
      expect(scrollTo).not.toHaveBeenCalled();
      expect(box.scrollTop).toBe(100);
    });
  });

  describe('見せる先の先頭を上端に保つ', () => {
    const list = () => screen.getByRole('list', { name: '会話' });
    /** 中身が伸びた（遅れて描画されるカード・折り返しの増加） */
    function grow(scrollHeight: number) {
      box.scrollHeight = scrollHeight;
      resize.fire();
    }

    it('開いたときに一番下で止まっていても、中身が伸びたら最後の項目の先頭へ置き直す', () => {
      render(<List mine={ai(10)} />);
      expect(box.scrollTop).toBe(700);
      grow(1800);
      expect(box.scrollTop).toBe(900);
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it('欄の大きさが変わっても、見せる先の先頭へ置き直す', () => {
      box.scrollHeight = 1800;
      render(<List mine={ai(10)} />);
      box.scrollTop = 850;
      box.clientHeight = 250;
      resize.fire();
      expect(box.scrollTop).toBe(900);
    });

    it('会話の欄と各項目（後から足された項目も）の大きさを監視する', () => {
      const { rerender } = render(<List mine={ai(2)} />);
      rerender(<List mine={ai(3)} />);
      expect(resize.observed).toEqual([list(), ...Array.from(list().children)]);
    });

    it('なめらかに送っている途中に中身が伸びたら、新しい位置へなめらかに送り直す', () => {
      box.scrollHeight = 1000;
      const { rerender } = render(<List mine={ai(5)} />);
      rerender(<List mine={ai(8)} />);
      expect(scrollTo).toHaveBeenLastCalledWith({ top: 500, behavior: 'smooth' });
      box.scrollTop = 600;
      grow(1800);
      expect(scrollTo).toHaveBeenCalledTimes(2);
      expect(scrollTo).toHaveBeenLastCalledWith({ top: 500, behavior: 'smooth' });
    });

    it('見せる先の先頭に着いて送り終えた（scrollend）後に中身が伸びたら、瞬時に置き直す', () => {
      const now = vi.spyOn(performance, 'now').mockReturnValue(10_000);
      box.scrollHeight = 1800;
      const { rerender } = render(<List mine={ai(5)} />);
      rerender(<List mine={ai(8)} />);
      box.scrollTop = 500;
      fireEvent(list(), new Event('scrollend'));
      // 足されてから 1 秒を過ぎた
      now.mockReturnValue(11_001);
      grow(2400);
      expect(box.scrollTop).toBe(500);
      expect(scrollTo).toHaveBeenCalledTimes(1);
    });

    it('先頭に着く前に送りが止まった（scrollend）だけなら、中身が伸びたらなめらかに送り直す', () => {
      box.scrollHeight = 1800;
      const { rerender } = render(<List mine={ai(5)} />);
      rerender(<List mine={ai(8)} />);
      box.scrollTop = 450;
      fireEvent(list(), new Event('scrollend'));
      grow(2400);
      expect(scrollTo).toHaveBeenCalledTimes(2);
      expect(scrollTo).toHaveBeenLastCalledWith({ top: 500, behavior: 'smooth' });
    });

    it('scrollend の無いブラウザでも、送り先に着いたら送り終えたとみなす', () => {
      const now = vi.spyOn(performance, 'now').mockReturnValue(10_000);
      box.scrollHeight = 1800;
      const { rerender } = render(<List mine={ai(5)} />);
      rerender(<List mine={ai(6)} />);
      box.scrollTop = 450;
      fireEvent.scroll(list());
      box.scrollTop = 500;
      fireEvent.scroll(list());
      // 足されてから 1 秒を過ぎた
      now.mockReturnValue(11_001);
      grow(2400);
      expect(scrollTo).toHaveBeenCalledTimes(1);
      expect(box.scrollTop).toBe(500);
    });

    it('送り先が一番下より下で一番下に着いても、中身が伸びたら見せる先の先頭までなめらかに送り続ける', () => {
      const { rerender } = render(<List mine={ai(8)} />);
      // 送り先は 8 番目の先頭 800。中身がまだ短く、ブラウザは一番下の 700 で送りを止める
      rerender(<List mine={ai(9)} />);
      box.scrollTop = 700;
      fireEvent.scroll(list());
      fireEvent(list(), new Event('scrollend'));
      // 足された項目の中身が後から描画されて伸びる
      grow(1800);
      expect(scrollTo).toHaveBeenCalledTimes(2);
      expect(scrollTo).toHaveBeenLastCalledWith({ top: 800, behavior: 'smooth' });
      expect(box.scrollTop).toBe(700);
    });

    it('送り先が一番下より下で一番下に着いた後、1 秒を過ぎた変化では瞬時に置き直し、操作しても送りを止める呼び出しはしない', () => {
      const now = vi.spyOn(performance, 'now').mockReturnValue(10_000);
      const { rerender } = render(<List mine={ai(8)} />);
      // 短い返答。送り先 800 は一番下 700 より下
      rerender(<List mine={ai(9)} />);
      box.scrollTop = 700;
      fireEvent.scroll(list());
      fireEvent(list(), new Event('scrollend'));
      now.mockReturnValue(11_001);
      // 境の線を動かして欄が縮む
      box.clientHeight = 250;
      resize.fire();
      expect(box.scrollTop).toBe(750);
      expect(scrollTo).toHaveBeenCalledTimes(1);
      fireEvent.wheel(list());
      expect(scrollTo).toHaveBeenCalledTimes(1);
    });

    it('足されてからちょうど 1 秒の変化までは、続きもなめらかに送る', () => {
      const now = vi.spyOn(performance, 'now').mockReturnValue(10_000);
      const { rerender } = render(<List mine={ai(8)} />);
      rerender(<List mine={ai(9)} />);
      box.scrollTop = 700;
      fireEvent.scroll(list());
      now.mockReturnValue(11_000);
      grow(1800);
      expect(scrollTo).toHaveBeenLastCalledWith({ top: 800, behavior: 'smooth' });
    });

    it('動きを減らす設定では送り終えた扱いにし、伸びたら瞬時に置き直す', () => {
      stubMatchMedia(true);
      const { rerender } = render(<List mine={ai(5)} />);
      rerender(<List mine={ai(8)} />);
      box.scrollTop = 700;
      grow(1800);
      expect(box.scrollTop).toBe(500);
      expect(scrollTo).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['ホイール', () => fireEvent.wheel(list(), { deltaY: -100 })],
      ['タッチ', () => fireEvent.touchStart(list())],
      ['クリック（スクロールバー）', () => fireEvent.pointerDown(list())],
      ['スクロールのキー（PageUp）', () => fireEvent.keyDown(document.body, { key: 'PageUp' })],
      ['スクロールのキー（Space）', () => fireEvent.keyDown(document.body, { key: ' ' })],
      [
        '会話の欄の中でのスクロールのキー',
        () => fireEvent.keyDown(list().children[0] as Element, { key: 'ArrowUp' }),
      ],
    ])('%s で操作したら見せる先を手放し、その後は中身が伸びても動かさない', (_, operate) => {
      box.scrollHeight = 1800;
      render(<List mine={ai(10)} />);
      operate();
      box.scrollTop = 300;
      grow(2400);
      box.clientHeight = 250;
      resize.fire();
      expect(box.scrollTop).toBe(300);
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it.each([
      ['文字のキー', 'a', () => document.body],
      ['入力欄での Space', ' ', () => document.body.appendChild(document.createElement('input'))],
      [
        'テキストエリアでの PageUp',
        'PageUp',
        () => document.body.appendChild(document.createElement('textarea')),
      ],
      [
        '編集できる要素での ArrowUp',
        'ArrowUp',
        () => {
          const div = document.body.appendChild(document.createElement('div'));
          div.setAttribute('contenteditable', 'true');
          return div;
        },
      ],
    ])('%s は操作とみなさず、なめらかな送りを止めない', (_, key, at) => {
      box.scrollHeight = 1800;
      const { rerender } = render(<List mine={ai(5)} />);
      rerender(<List mine={ai(6)} />);
      box.scrollTop = 450;
      fireEvent.keyDown(at(), { key });
      expect(scrollTo).toHaveBeenCalledTimes(1);
      // 見せる先を保っている
      fireEvent(list(), new Event('scrollend'));
      grow(2400);
      expect(scrollTo).toHaveBeenLastCalledWith({ top: 500, behavior: 'smooth' });
    });

    it.each([
      [
        '欄の外のボタンでの Space',
        ' ',
        () => document.body.appendChild(document.createElement('button')),
      ],
      [
        'plaintext-only の編集できる要素での Space',
        ' ',
        () => {
          const div = document.body.appendChild(document.createElement('div'));
          div.setAttribute('contenteditable', 'plaintext-only');
          return div;
        },
      ],
    ])('%s は会話の欄を動かさないので、見せる先を手放さない', (_, key, at) => {
      box.scrollHeight = 1800;
      render(<List mine={ai(10)} />);
      fireEvent.keyDown(at(), { key });
      box.scrollTop = 0;
      grow(2400);
      expect(box.scrollTop).toBe(900);
    });

    it.each([
      [
        'Shadow DOM（質問カード）の中のボタンでの PageDown',
        'PageDown',
        (item: Element) => {
          const host = item.appendChild(document.createElement('div'));
          return host.attachShadow({ mode: 'open' }).appendChild(document.createElement('button'));
        },
      ],
      [
        '会話の欄の中のチェックボックスでの PageUp',
        'PageUp',
        (item: Element) => {
          const check = item.appendChild(document.createElement('input'));
          check.type = 'checkbox';
          return check;
        },
      ],
    ])('%s は会話の欄を動かすので、見せる先を手放す', (_, key, at) => {
      box.scrollHeight = 1800;
      render(<List mine={ai(10)} />);
      at(list().children[0] as Element).dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, composed: true }),
      );
      box.scrollTop = 300;
      grow(2400);
      expect(box.scrollTop).toBe(300);
    });

    it('Shadow DOM の中の入力欄で打ったキーも、入力として扱う', () => {
      box.scrollHeight = 1800;
      const { rerender } = render(<List mine={ai(5)} />);
      rerender(<List mine={ai(6)} />);
      const host = document.body.appendChild(document.createElement('div'));
      const input = host
        .attachShadow({ mode: 'open' })
        .appendChild(document.createElement('input'));
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: ' ', bubbles: true, composed: true }),
      );
      expect(scrollTo).toHaveBeenCalledTimes(1);
    });

    it('位置が動かない送り（会話が欄に収まっている）は、送り終えたとみなす', () => {
      const now = vi.spyOn(performance, 'now').mockReturnValue(10_000);
      box.scrollHeight = 300;
      const { rerender } = render(<List mine={[]} />);
      rerender(<List mine={ai(1)} />);
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 0, behavior: 'smooth' });
      now.mockReturnValue(11_001);
      box.clientHeight = 250;
      box.scrollHeight = 350;
      resize.fire();
      expect(scrollTo).toHaveBeenCalledTimes(1);
      fireEvent.wheel(list());
      expect(scrollTo).toHaveBeenCalledTimes(1);
    });

    it('なめらかに送っている途中に操作したら、その場で送りを止める', () => {
      box.scrollHeight = 1800;
      const { rerender } = render(<List mine={ai(5)} />);
      rerender(<List mine={ai(6)} />);
      box.scrollTop = 450;
      fireEvent.touchStart(list());
      expect(scrollTo).toHaveBeenLastCalledWith({ top: 450, behavior: 'instant' });
      expect(scrollTo.mock.contexts[1]).toBe(list());
    });

    it.each([
      ['ピクセル', 0, -300, 150],
      ['行', 1, -3, 330],
      ['ページ', 2, -1, 150],
    ])(
      'なめらかに送っている途中のホイール（%s単位）は、ブラウザに任せずに受け止め、送りを止めてホイールの分だけ動かす',
      (_, deltaMode, deltaY, top) => {
        box.scrollHeight = 1800;
        const { rerender } = render(<List mine={ai(5)} />);
        rerender(<List mine={ai(6)} />);
        box.scrollTop = 450;
        // fireEvent は、preventDefault されたら false を返す
        expect(fireEvent.wheel(list(), { deltaY, deltaMode })).toBe(false);
        expect(scrollTo).toHaveBeenCalledTimes(2);
        expect(scrollTo).toHaveBeenLastCalledWith({ top, behavior: 'instant' });
      },
    );

    it.each([
      ['Ctrl を押したホイール（拡大縮小）', { deltaY: -300, ctrlKey: true }],
      ['横のホイール', { deltaX: 300, deltaY: 10 }],
    ])(
      'なめらかに送っている途中の%sは、操作とみなさず、ブラウザに任せて送りを続ける',
      (_, init) => {
        vi.spyOn(performance, 'now').mockReturnValue(10_000);
        box.scrollHeight = 1800;
        const { rerender } = render(<List mine={ai(5)} />);
        rerender(<List mine={ai(6)} />);
        box.scrollTop = 450;
        expect(fireEvent.wheel(list(), init)).toBe(true);
        expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 500, behavior: 'smooth' });
        grow(2400);
        expect(scrollTo).toHaveBeenLastCalledWith({ top: 500, behavior: 'smooth' });
      },
    );

    it.each([
      ['Ctrl を押したホイール（拡大縮小）', { deltaY: -300, ctrlKey: true }],
      ['縦に動かないホイール', { deltaX: 300, deltaY: 0 }],
    ])('送り終えた後の%sでは、見せる先を手放さない', (_, init) => {
      box.scrollHeight = 1800;
      render(<List mine={ai(10)} />);
      fireEvent.wheel(list(), init);
      box.scrollTop = 0;
      grow(2400);
      expect(box.scrollTop).toBe(900);
    });

    it('ホイールを止める（passive でない）リスナーは、なめらかに送っている間だけ付ける', () => {
      const add = vi.spyOn(HTMLElement.prototype, 'addEventListener');
      const remove = vi.spyOn(HTMLElement.prototype, 'removeEventListener');
      const blocking = () =>
        add.mock.calls.filter(
          ([type, , options]) => type === 'wheel' && options instanceof Object && !options.passive,
        );
      box.scrollHeight = 1800;
      const { rerender } = render(<List mine={ai(5)} />);
      expect(blocking()).toEqual([]);
      rerender(<List mine={ai(6)} />);
      expect(blocking()).toHaveLength(1);
      const [, listener] = blocking()[0] as [string, EventListener];
      box.scrollTop = 500;
      fireEvent.scroll(list());
      expect(remove).toHaveBeenCalledWith('wheel', listener);
      // 着いた後に中身が伸びても（1 秒の間はなめらかに送り直す）、もう一度付ける
      grow(2400);
      expect(blocking()).toHaveLength(2);
    });

    it('閉じたら、送っている途中のホイールのリスナーも外す', () => {
      const remove = vi.spyOn(HTMLElement.prototype, 'removeEventListener');
      box.scrollHeight = 1800;
      const { rerender, unmount } = render(<List mine={ai(5)} />);
      rerender(<List mine={ai(6)} />);
      unmount();
      expect(remove.mock.calls.filter(([type]) => type === 'wheel').length).toBeGreaterThanOrEqual(
        2,
      );
    });

    it('送り終えた後のホイールは、ブラウザに任せる', () => {
      box.scrollHeight = 1800;
      render(<List mine={ai(10)} />);
      expect(fireEvent.wheel(list(), { deltaY: -300 })).toBe(true);
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it('送り終えた後に操作しても、送りを止める呼び出しはしない', () => {
      box.scrollHeight = 1800;
      render(<List mine={ai(10)} />);
      fireEvent.wheel(list());
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it('手放した後に項目が足されたら、その先頭を新しい見せる先にする', () => {
      const { rerender } = render(<List mine={ai(5)} />);
      fireEvent.wheel(list());
      rerender(<List mine={ai(8)} />);
      box.scrollTop = 500;
      fireEvent(list(), new Event('scrollend'));
      grow(1800);
      expect(box.scrollTop).toBe(500);
    });

    it('たたんでいる間は置き直さない', () => {
      box.scrollHeight = 1800;
      render(<List mine={ai(10)} />);
      box.scrollTop = 0;
      collapse();
      expect(box.scrollTop).toBe(0);
    });

    it('閉じたら操作の監視をやめる', () => {
      const remove = vi.spyOn(document, 'removeEventListener');
      const { unmount } = render(<List mine={ai(2)} />);
      unmount();
      expect(remove).toHaveBeenCalledWith('keydown', expect.any(Function));
    });
  });

  describe('たたんだチャットを開いたとき', () => {
    it('たたんで開き直したら、最後の項目の先頭を瞬時に出す', () => {
      box.scrollHeight = 1800;
      render(<List mine={ai(10)} />);
      box.scrollTop = 0;
      collapse();
      expect(box.scrollTop).toBe(0);
      expand();
      expect(box.scrollTop).toBe(900);
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it('たたんだ状態で開いたプロジェクトも、チャットを開いたら最後の項目の先頭を出す', () => {
      box.scrollHeight = 1800;
      box.hidden = true;
      box.clientHeight = 0;
      render(<List mine={ai(10)} />);
      box.scrollTop = 0;
      expand();
      expect(box.scrollTop).toBe(900);
    });

    it('たたんでいる間に項目が足されても、開いたら最後の項目の先頭を瞬時に出す', () => {
      box.scrollHeight = 1800;
      const { rerender } = render(<List mine={ai(5)} />);
      collapse();
      rerender(<List mine={[...ai(5), true, false, false]} />);
      expand();
      // 最後の項目（7 番目）の先頭
      expect(box.scrollTop).toBe(700);
    });

    it('たたんだまま会話が 0 項目で開いても何もしない', () => {
      box.hidden = true;
      render(<List mine={[]} />);
      expand();
      expect(box.scrollTop).toBe(0);
    });

    it('閉じたら大きさの監視をやめる', () => {
      const { unmount } = render(<List mine={ai(2)} />);
      unmount();
      expect(resize.disconnect).toHaveBeenCalledTimes(1);
    });

    it('読み込み中は監視しない', () => {
      render(<List mine={null} />);
      expect(resize.observed).toEqual([]);
    });

    it('ResizeObserver の無い環境でも、開いたら最後の項目の先頭を出し、足された項目へ送る', () => {
      vi.stubGlobal('ResizeObserver', undefined);
      box.scrollHeight = 1800;
      const { rerender, unmount } = render(<List mine={ai(5)} />);
      expect(box.scrollTop).toBe(400);
      rerender(<List mine={ai(6)} />);
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 500, behavior: 'smooth' });
      unmount();
    });
  });
});
