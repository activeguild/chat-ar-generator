import { describe, expect, it } from 'vitest';
import type { ImageTrackingPart } from '../imageTracking/config';
import { keepPartInfo } from './partInfo';

const at = { x: 0, y: 0, z: 0, size: 0.5, tilt: 0, appear: 'pop' } as const;
const apple = { heading: 'りんご', text: '長野県産' };
const pear = { heading: 'なし', text: '' };
const heart = (patch: object = {}): ImageTrackingPart =>
  ({
    type: 'shape',
    shape: 'heart',
    color: '#FF0000',
    spin: false,
    ...at,
    ...patch,
  }) as ImageTrackingPart;
const star = (patch: object = {}) => heart({ shape: 'star', ...patch });
const text = (patch: object = {}): ImageTrackingPart =>
  ({ type: 'text', text: 'A', color: '#FFFFFF', ...at, ...patch }) as ImageTrackingPart;
const image = (patch: object = {}): ImageTrackingPart =>
  ({ type: 'image', file: 'image-2.png', ...at, ...patch }) as ImageTrackingPart;
const link = { type: 'link', label: '買う' } as ImageTrackingPart;

const KEPT = (names: string) =>
  `parts の info は書かれていなかったので、前の説明を残しました（${names}）。やめるときは、その部品の info に null を書いてください。`;
const LOST = (names: string) =>
  `前の説明（${names}）は、どの部品のものか決められないので外れました。残すときは、その部品に info を書いて、もう一度書き出してください。`;

describe('keepPartInfo（省いた説明の引き継ぎ。part-tap-info.md の R10）', () => {
  it('前の設定が無い・前に説明が無いときは、そのまま返す', () => {
    const next = [heart({ info: apple }), text()];
    expect(keepPartInfo(null, next)).toEqual({ parts: next, notice: '' });
    expect(keepPartInfo([heart(), link], next)).toEqual({ parts: next, notice: '' });
  });

  it('null を書いた部品は、説明の項目ごと消す。前の説明は戻さない', () => {
    expect(keepPartInfo(null, [heart({ info: null })])).toEqual({ parts: [heart()], notice: '' });
    expect(keepPartInfo([heart({ info: apple })], [heart({ info: null })])).toEqual({
      parts: [heart()],
      notice: '',
    });
  });

  it.each([
    ['3D の形', heart],
    ['文字', text],
    ['画像', image],
  ])('%s: 色や大きさだけを変えた同じ部品には、前の説明を残す', (_, make) => {
    const { parts, notice } = keepPartInfo([make({ info: apple })], [make({ size: 1 })]);
    expect(parts).toEqual([make({ size: 1, info: apple })]);
    expect(notice).toBe(KEPT('りんご'));
  });

  it('部品の中身（形・文・画像）を変えたときは、説明が合うか分からないので、付けずに知らせる', () => {
    for (const [before, after] of [
      [heart({ info: apple }), star()],
      [text({ info: apple }), text({ text: 'A!' })],
      [image({ info: apple }), image({ file: 'image-5.png' })],
    ] as const) {
      expect(keepPartInfo([before], [after])).toEqual({ parts: [after], notice: LOST('りんご') });
    }
  });

  it('文の違う部品を、文も場所も直して入れ替えたときも、隣の説明を付けない', () => {
    const next = [text({ text: 'A!', x: 1 }), text({ text: 'B!', x: 0 })];
    const before = [text({ info: apple }), text({ text: 'B', x: 1, info: pear })];
    expect(keepPartInfo(before, next)).toEqual({ parts: next, notice: LOST('りんご・なし') });
  });

  it.each([
    ['写した説明', { info: apple }, { info: apple }],
    ['やめる印（null）', { info: null }, {}],
  ])('%sが 1 つ書かれていても、残りの外れた説明は知らせる', (_, written, result) => {
    expect(
      keepPartInfo(
        [heart({ x: 0, info: apple }), heart({ x: 1, info: pear })],
        [heart({ x: 0.1, ...written }), heart({ x: 0.5 }), heart({ x: 0.9 })],
      ),
    ).toEqual({
      parts: [heart({ x: 0.1, ...result }), heart({ x: 0.5 }), heart({ x: 0.9 })],
      notice: LOST('なし'),
    });
  });

  it('同じ部品が 2 つあるときは、場所の同じものどうしを組にする', () => {
    const { parts, notice } = keepPartInfo(
      [heart({ x: 0, info: apple }), heart({ x: 1, info: pear })],
      [heart({ x: 1 }), heart({ x: 0 })],
    );
    expect(parts).toEqual([heart({ x: 1, info: pear }), heart({ x: 0, info: apple })]);
    expect(notice).toBe(KEPT('りんご・なし'));
  });

  it('全部の場所を動かしても、同じ部品の数が同じなら、並びの順に組にする', () => {
    const { parts } = keepPartInfo(
      [heart({ x: 0, info: apple }), link, heart({ x: 1, info: pear })],
      [heart({ x: 0.2 }), heart({ x: 0.8 }), link],
    );
    expect(parts).toEqual([heart({ x: 0.2, info: apple }), heart({ x: 0.8, info: pear }), link]);
  });

  it('片方だけに説明がある同じ部品を動かしても、説明の無かったほうには付けない', () => {
    const { parts } = keepPartInfo(
      [heart({ x: 0 }), heart({ x: 1, info: pear })],
      [heart({ x: 0.2 }), heart({ x: 0.8 })],
    );
    expect(parts).toEqual([heart({ x: 0.2 }), heart({ x: 0.8, info: pear })]);
  });

  it('同じ部品の数が変わり、場所も違うときは、付けずに外れたことを知らせる', () => {
    const { parts, notice } = keepPartInfo(
      [heart({ x: 0, info: apple }), heart({ x: 1, info: pear })],
      [heart({ x: 0.5 })],
    );
    expect(parts).toEqual([heart({ x: 0.5 })]);
    expect(notice).toBe(LOST('りんご・なし'));
  });

  it('部品ごと消したとき・別の部品に写したときは、知らせない', () => {
    expect(keepPartInfo([heart({ info: apple })], [text()])).toEqual({
      parts: [text()],
      notice: '',
    });
    const moved = [star({ x: 1, info: apple }), text()];
    expect(keepPartInfo([heart({ info: apple })], moved)).toEqual({ parts: moved, notice: '' });
    // 前の場所に別の中身の部品を置いたときも、写した先だけに付ける
    const replaced = [star({ x: 1, info: apple }), heart({ shape: 'cloud' })];
    expect(keepPartInfo([heart({ info: apple })], replaced)).toEqual({
      parts: replaced,
      notice: '',
    });
  });

  it('同じ説明をほかの部品にも書いたとき、元の部品の説明も残す', () => {
    const { parts, notice } = keepPartInfo(
      [heart({ info: apple })],
      [heart(), star({ x: 1, info: apple })],
    );
    expect(parts).toEqual([heart({ info: apple }), star({ x: 1, info: apple })]);
    expect(notice).toBe(KEPT('りんご'));
  });

  it('書かれた説明は、そのまま使う', () => {
    const next = [heart({ info: pear })];
    expect(keepPartInfo([heart({ info: apple })], next)).toEqual({ parts: next, notice: '' });
  });

  it('左右を入れ替えても、説明は中身の同じ部品に付いていく', () => {
    const a = (patch: object) => text({ text: 'A', ...patch });
    const b = (patch: object) => text({ text: 'B', ...patch });
    expect(
      keepPartInfo(
        [a({ x: -1, info: apple }), b({ x: 1, info: pear })],
        [a({ x: 1 }), b({ x: -1 })],
      ).parts,
    ).toEqual([a({ x: 1, info: apple }), b({ x: -1, info: pear })]);
    // 説明の無い部品と入れ替えても移らない
    expect(
      keepPartInfo([a({ x: -1, info: apple }), b({ x: 1 })], [a({ x: 1 }), b({ x: -1 })]).parts,
    ).toEqual([a({ x: 1, info: apple }), b({ x: -1 })]);
  });

  describe('色だけが違う同じ形（色分けしたピンなど）', () => {
    const red = (patch: object) => heart({ color: '#FF0000', ...patch });
    const blue = (patch: object) => heart({ color: '#0000FF', ...patch });
    const green = (patch: object) => heart({ color: '#00FF00', ...patch });
    const before = [red({ x: -1, info: apple }), blue({ x: 1, info: pear })];

    it.each([
      ['入れ替えか塗り替えか分からない', [blue({ x: -1 }), red({ x: 1 })]],
      [
        '小文字の色で入れ替えた',
        [red({ x: 1, color: '#ff0000' }), blue({ x: -1, color: '#0000ff' })],
      ],
      ['隣の前の色に塗り替えた', [blue({ x: -1 }), green({ x: 1 })]],
      ['片方を消して、空いた所へ寄せた', [blue({ x: -1 })]],
      ['どちらも色と場所を変えた', [green({ x: 2 }), green({ x: 3 })]],
    ])('%sときは、色と場所の手がかりが食い違うので、付けずに知らせる', (_, next) => {
      expect(keepPartInfo(before, next)).toEqual({ parts: next, notice: LOST('りんご・なし') });
    });

    it('決められないときも、同じ見た目の部品に null や説明が書かれていれば、知らせない', () => {
      const old = [red({ x: -1, info: apple }), blue({ x: 1 })];
      expect(keepPartInfo(old, [red({ x: 1, info: null }), blue({ x: -1 })])).toEqual({
        parts: [red({ x: 1 }), blue({ x: -1 })],
        notice: '',
      });
      const next = [red({ x: 1, info: pear }), blue({ x: -1 })];
      expect(keepPartInfo(old, next)).toEqual({ parts: next, notice: '' });
    });

    it('手がかりが食い違わなければ、色か場所の同じ部品に残す', () => {
      expect(keepPartInfo(before, [red({ x: 2 }), blue({ x: 3 })]).parts).toEqual([
        red({ x: 2, info: apple }),
        blue({ x: 3, info: pear }),
      ]);
      expect(keepPartInfo(before, [green({ x: -1 }), blue({ x: 1 })]).parts).toEqual([
        green({ x: -1, info: apple }),
        blue({ x: 1, info: pear }),
      ]);
      // 1 つずつなら、色も場所も変わっていても同じ部品
      expect(keepPartInfo([red({ x: 0, info: apple })], [blue({ x: 1 })]).parts).toEqual([
        blue({ x: 1, info: apple }),
      ]);
    });
  });

  it('同じ見た目の部品を、隣の場所までまとめてずらしたときは、動いたほうを決めずに知らせる', () => {
    expect(
      keepPartInfo(
        [heart({ x: 0, info: apple }), heart({ x: 1, info: pear })],
        [heart({ x: 1 }), heart({ x: 2 })],
      ),
    ).toEqual({
      parts: [heart({ x: 1, info: pear }), heart({ x: 2 })],
      notice: KEPT('なし') + LOST('りんご'),
    });
  });

  it('前の場所に別の中身の部品が来ても、元の中身の部品が残っていれば、そこには付けない', () => {
    const next = [text({ text: 'B', x: 0 }), text({ x: 1 }), text({ x: 2 })];
    expect(keepPartInfo([text({ x: 0, info: apple })], next)).toEqual({
      parts: next,
      notice: LOST('りんご'),
    });
  });

  it('決められない部品が残っているときに、色の違う部品の説明を代わりに付けない', () => {
    const cherry = { heading: 'さくらんぼ', text: '' };
    const blue = heart({ x: 5, color: '#0000FF', info: cherry });
    expect(
      keepPartInfo(
        [heart({ x: 0, info: apple }), heart({ x: 1, info: pear }), blue],
        [heart({ x: 1 }), heart({ x: 2 })],
      ),
    ).toEqual({
      parts: [heart({ x: 1, info: pear }), heart({ x: 2 })],
      notice: KEPT('なし') + LOST('りんご・さくらんぼ'),
    });
  });

  describe('同じ場所に重ねた、大きさだけが違う同じ形', () => {
    const big = (patch: object = {}) => heart({ size: 1, ...patch });
    const small = (patch: object = {}) => heart({ size: 0.3, ...patch });
    const before = [big({ info: apple }), small({ info: pear })];

    it('片方を消しても・並びを変えても、大きさの同じ部品に残す', () => {
      expect(keepPartInfo(before, [small()]).parts).toEqual([small({ info: pear })]);
      expect(keepPartInfo(before, [small(), big()]).parts).toEqual([
        small({ info: pear }),
        big({ info: apple }),
      ]);
    });

    it('片方を消して大きさも変えたときは、付けずに知らせる', () => {
      const next = [heart({ size: 0.6 })];
      expect(keepPartInfo(before, next)).toEqual({ parts: next, notice: LOST('りんご・なし') });
    });
  });

  it.each([
    ['大きさ', { size: 1 }, { size: 0.3 }],
    ['傾き', { tilt: 90 }, { tilt: 0 }],
    ['回るか', { spin: true }, { spin: false }],
  ])('%sだけが違う同じ形の場所を入れ替えたときは、付けずに知らせる', (_, a, b) => {
    const next = [heart({ x: 1, ...a }), heart({ x: 0, ...b })];
    for (const list of [next, [...next].reverse()]) {
      expect(
        keepPartInfo([heart({ x: 0, ...a, info: apple }), heart({ x: 1, ...b, info: pear })], list),
      ).toEqual({ parts: list, notice: LOST('りんご・なし') });
    }
  });

  it('大きさの違う同じ形を、まとめて動かしたときは残す', () => {
    expect(
      keepPartInfo(
        [heart({ x: 0, size: 1, info: apple }), heart({ x: 1, size: 0.3, info: pear })],
        [heart({ x: 2, size: 1 }), heart({ x: 3, size: 0.3 })],
      ).parts,
    ).toEqual([heart({ x: 2, size: 1, info: apple }), heart({ x: 3, size: 0.3, info: pear })]);
  });

  it('同じ形を足しながら大きさを変えたときは、前の大きさの部品が別の場所に無ければ、同じ場所の部品に残す', () => {
    const before = [heart({ info: apple })];
    expect(keepPartInfo(before, [heart({ size: 1 }), heart({ x: 2, size: 2 })]).parts).toEqual([
      heart({ size: 1, info: apple }),
      heart({ x: 2, size: 2 }),
    ]);
    // 動かして別のものを足したのか、大きくして足したのかが分からない
    const next = [heart({ size: 1 }), heart({ x: 2 })];
    expect(keepPartInfo(before, next)).toEqual({ parts: next, notice: LOST('りんご') });
  });

  it('全部の色を塗り替えても、場所の同じ部品に残す', () => {
    const next = (patch: object) => heart({ color: '#00FF00', ...patch });
    expect(
      keepPartInfo(
        [heart({ x: 0, info: apple }), heart({ x: 1, info: pear })],
        [next({ x: 0 }), next({ x: 1 })],
      ).parts,
    ).toEqual([next({ x: 0, info: apple }), next({ x: 1, info: pear })]);
  });

  it('同じ見た目の部品のうち 1 つだけを動かしたときは、残りの 1 つに残す', () => {
    expect(
      keepPartInfo(
        [heart({ x: 0, info: apple }), heart({ x: 1, info: pear })],
        [heart({ x: 0 }), heart({ x: 2 })],
      ).parts,
    ).toEqual([heart({ x: 0, info: apple }), heart({ x: 2, info: pear })]);
  });

  it('中身と場所を同時に変えて決められないときも、外れた見出しを知らせる', () => {
    const next = [text({ text: 'A2', x: 1 })];
    expect(keepPartInfo([text({ x: -1, info: apple })], next)).toEqual({
      parts: next,
      notice: LOST('りんご'),
    });
  });

  it('同じ説明の部品が 2 つあり、片方だけ書かれたときも、もう片方の説明を残す', () => {
    const { parts, notice } = keepPartInfo(
      [heart({ x: 0, info: apple }), heart({ x: 1, info: apple })],
      [heart({ x: 0, info: apple }), heart({ x: 1 })],
    );
    expect(parts).toEqual([heart({ x: 0, info: apple }), heart({ x: 1, info: apple })]);
    expect(notice).toBe(KEPT('りんご'));
  });

  it.each([
    ['やめた', null, {}],
    ['書き直した', pear, { info: pear }],
  ])('説明を%sとき、同じ中身の部品がほかにあっても、外れたとは知らせない', (_, info, rest) => {
    expect(
      keepPartInfo(
        [heart({ x: 0, info: apple }), heart({ x: 1 })],
        [heart({ x: 0, info }), heart({ x: 1 })],
      ),
    ).toEqual({ parts: [heart({ x: 0, ...rest }), heart({ x: 1 })], notice: '' });
  });
});
