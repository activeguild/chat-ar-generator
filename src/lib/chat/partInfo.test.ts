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
  `前の説明（${names}）は、付いていた部品が無くなったか、どの部品のものか決められないので外れました。残すときは、その部品に info を書いて、もう一度書き出してください。`;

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

  it('同じ形が 2 つあっても、動きを付けただけなら前の説明を残す（part-motion.md の R9）', () => {
    const before = [star({ x: -0.5, info: apple }), star({ x: 0.5, info: pear })];
    const next = [star({ x: -0.5, motion: 'float' }), star({ x: 0.5, motion: 'float' })];
    expect(keepPartInfo(before, next).parts).toEqual([
      star({ x: -0.5, motion: 'float', info: apple }),
      star({ x: 0.5, motion: 'float', info: pear }),
    ]);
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
    ['写した説明', { info: apple }, { info: apple }, 'なし'],
    ['やめる印（null）', { info: null }, {}, 'りんご・なし'],
  ])('%sが 1 つ書かれていても、残りの外れた説明は知らせる', (_, written, result, lost) => {
    expect(
      keepPartInfo(
        [heart({ x: 0, info: apple }), heart({ x: 1, info: pear })],
        [heart({ x: 0.1, ...written }), heart({ x: 0.5 }), heart({ x: 0.9 })],
      ),
    ).toEqual({
      parts: [heart({ x: 0.1, ...result }), heart({ x: 0.5 }), heart({ x: 0.9 })],
      notice: LOST(lost),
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

  it('同じ形の 2 つ以上を変えたときは、入れ替えたのか直したのかが分からないので、付けずに知らせる', () => {
    const before = [heart({ x: 0, info: apple }), link, heart({ x: 1, info: pear })];
    for (const next of [
      [heart({ x: 0.2 }), heart({ x: 0.8 }), link],
      [heart({ x: 0, color: '#00FF00' }), heart({ x: 1, color: '#00FF00' }), link],
      [heart({ x: 0, size: 1 }), heart({ x: 1, size: 0.3 }), link],
    ]) {
      expect(keepPartInfo(before, next)).toEqual({ parts: next, notice: LOST('りんご・なし') });
    }
    // 変えたのが 1 つだけなら残す
    const { parts } = keepPartInfo(before, [heart({ x: 0 }), heart({ x: 0.8 }), link]);
    expect(parts).toEqual([heart({ x: 0, info: apple }), heart({ x: 0.8, info: pear }), link]);
  });

  it('同じ部品の数が変わり、場所も違うときは、付けずに外れたことを知らせる', () => {
    const { parts, notice } = keepPartInfo(
      [heart({ x: 0, info: apple }), heart({ x: 1, info: pear })],
      [heart({ x: 0.5 })],
    );
    expect(parts).toEqual([heart({ x: 0.5 })]);
    expect(notice).toBe(LOST('りんご・なし'));
  });

  it('部品ごと消したときも、黙って消さずに知らせる。別の部品に写したときは知らせない', () => {
    // 種類を変えて差し替えたのか、消したのかは見分けられない
    for (const next of [[text()], [image()], []]) {
      expect(keepPartInfo([heart({ info: apple })], next)).toEqual({
        parts: next,
        notice: LOST('りんご'),
      });
    }
    const moved = [star({ x: 1, info: apple }), text()];
    expect(keepPartInfo([heart({ info: apple })], moved)).toEqual({ parts: moved, notice: '' });
  });

  it('場所も色も違う同じ形は、消して別の物を足したとみなし、説明を付けない', () => {
    const next = [heart({ x: 1.2, color: '#FFFF00', size: 1.5 })];
    expect(keepPartInfo([heart({ info: apple })], next)).toEqual({
      parts: next,
      notice: LOST('りんご'),
    });
    // 文と画像は、中身が同じなら同じ部品
    for (const make of [text, image]) {
      expect(keepPartInfo([make({ info: apple })], [make({ x: 1, size: 1 })]).parts).toEqual([
        make({ x: 1, size: 1, info: apple }),
      ]);
    }
  });

  it('動かした同じ形の片方にだけ説明が書かれたときは、もう片方の説明を知らせる', () => {
    const next = [heart({ x: 5, info: pear }), heart({ x: 6 })];
    expect(keepPartInfo([heart({ x: 0, info: apple }), heart({ x: 1, info: pear })], next)).toEqual(
      { parts: next, notice: LOST('りんご') },
    );
  });

  it('同じ説明をほかの部品にも書いたとき、元の部品の説明も残す', () => {
    const { parts, notice } = keepPartInfo(
      [heart({ info: apple })],
      [heart(), star({ x: 1, info: apple })],
    );
    expect(parts).toEqual([heart({ info: apple }), star({ x: 1, info: apple })]);
    expect(notice).toBe(KEPT('りんご'));
  });

  it('既定の値を書いたか省いたかだけの違いは、変わっていないとみなす', () => {
    const plain = [heart({ x: 0 }), heart({ x: 1 })];
    const written = plain.map((part) => ({ ...part, delay: 0, afterVideo: false }));
    const explained = (list: ImageTrackingPart[]) =>
      [apple, pear].map((info, i) => ({ ...list[i], info }) as ImageTrackingPart);
    expect(keepPartInfo(explained(written), plain).parts).toEqual(explained(plain));
    expect(keepPartInfo(explained(plain), written).parts).toEqual(explained(written));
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
    ])('%sときは、どちらの説明か決められないので、付けずに知らせる', (_, next) => {
      expect(keepPartInfo(before, next)).toEqual({ parts: next, notice: LOST('りんご・なし') });
    });

    it('決められない部品のすべてに null か説明が書かれていれば、知らせない', () => {
      const next = [red({ x: 1, info: null }), blue({ x: -1, info: pear })];
      expect(keepPartInfo(before, next)).toEqual({
        parts: [red({ x: 1 }), blue({ x: -1, info: pear })],
        notice: '',
      });
      // 省いた部品が残っていれば、その部品のものだったかもしれない
      const added = [red({ x: 0.5 }), red({ x: -0.5, info: pear })];
      expect(keepPartInfo([red({ x: 0, info: apple })], added)).toEqual({
        parts: added,
        notice: LOST('りんご'),
      });
    });

    it('やめた説明と同じ文を別の部品に写したとき、写した分を外れたと数えない', () => {
      const next = [heart({ info: null }), text({ info: apple })];
      expect(keepPartInfo([heart({ info: apple }), star({ x: 1, info: apple })], next)).toEqual({
        parts: [heart(), text({ info: apple })],
        notice: '',
      });
    });

    it('同じ文の説明がほかの部品に残っていても、外れた分は知らせる', () => {
      for (const info of [{ info: apple }, {}]) {
        const { parts, notice } = keepPartInfo(
          [heart({ info: apple }), star({ x: 1, info: apple })],
          [heart({ shape: 'moon' }), star({ x: 1, ...info })],
        );
        expect(parts).toEqual([heart({ shape: 'moon' }), star({ x: 1, info: apple })]);
        expect(notice).toBe(('info' in info ? '' : KEPT('りんご')) + LOST('りんご'));
      }
    });

    it('変えたのが 1 つだけなら、色か場所の同じ部品に残す', () => {
      expect(keepPartInfo(before, [red({ x: 2 }), blue({ x: 1 })]).parts).toEqual([
        red({ x: 2, info: apple }),
        blue({ x: 1, info: pear }),
      ]);
      expect(keepPartInfo(before, [green({ x: -1 }), blue({ x: 1 })]).parts).toEqual([
        green({ x: -1, info: apple }),
        blue({ x: 1, info: pear }),
      ]);
    });
  });

  it('同じ見た目の部品を、隣の場所までまとめてずらしたときは、重なった場所の説明も付けずに知らせる', () => {
    const cherry = { heading: 'さくらんぼ', text: '' };
    const before = [
      heart({ x: 0, info: apple }),
      heart({ x: 0.5, info: pear }),
      heart({ x: 1, info: cherry }),
    ];
    const next = [heart({ x: 0.5 }), heart({ x: 1 }), heart({ x: 1.5 })];
    expect(keepPartInfo(before, next)).toEqual({
      parts: next,
      notice: LOST('りんご・なし・さくらんぼ'),
    });
    // 丸めた座標で書かれても同じ
    const third = [-0.33, 0, 0.33].map((x, i) => ({ ...before[i], x }) as ImageTrackingPart);
    const rounded = [heart({ x: 0 }), heart({ x: 0.33 }), heart({ x: 0.67 })];
    expect(keepPartInfo(third, rounded).parts).toEqual(rounded);
    // 1 つを少しだけ動かしたのは、まとめてずらしたのではない
    for (const x of [0, 1, 2]) {
      const list = [0, 1, 2].map((at, i) => ({ ...before[i], x: at }) as ImageTrackingPart);
      const nudged = list.map((part, i) => (i === x ? { ...part, x: part.x + 0.01 } : part));
      const omitted = nudged.map((part) => heart({ x: part.x }));
      expect(keepPartInfo(list, omitted).parts).toEqual(nudged);
    }
    // 消しただけ・足しただけなら、残りはそのまま
    expect(keepPartInfo(before, [heart({ x: 0.5 }), heart({ x: 1 })]).parts).toEqual(
      before.slice(1),
    );
    const added = [heart({ x: -1 }), heart({ x: 0 }), heart({ x: 0.5 }), heart({ x: 1 })];
    expect(keepPartInfo(before, added).parts).toEqual([heart({ x: -1 }), ...before]);
  });

  it('前の場所に別の中身の部品が来ても、元の中身の部品が残っていれば、そこには付けない', () => {
    const next = [text({ text: 'B', x: 0 }), text({ x: 1 }), text({ x: 2 })];
    expect(keepPartInfo([text({ x: 0, info: apple })], next)).toEqual({
      parts: next,
      notice: LOST('りんご'),
    });
  });

  it('1 つを足して 1 つを動かしても、見た目の違う、変えていない部品には残す', () => {
    const cherry = { heading: 'さくらんぼ', text: '' };
    const blue = heart({ x: 1, color: '#0000FF' });
    const before = [
      heart({ info: apple }),
      { ...blue, info: pear } as ImageTrackingPart,
      heart({ x: 2, color: '#00FF00', info: cherry }),
    ];
    const yellow = heart({ x: -1, color: '#FFFF00' });
    const moved = heart({ x: 2.2, color: '#00FF00' });
    expect(keepPartInfo(before, [yellow, heart(), blue, moved])).toEqual({
      parts: [yellow, before[0], before[1], moved],
      notice: KEPT('りんご・なし') + LOST('さくらんぼ'),
    });
  });

  it('真ん中を消して最後に足したときも、設定の変わらない部品には残す', () => {
    const cherry = { heading: 'さくらんぼ', text: '' };
    const before = [
      heart({ info: apple }),
      heart({ x: 1, info: pear }),
      heart({ x: 2, info: cherry }),
    ];
    expect(keepPartInfo(before, [heart(), heart({ x: 2 }), heart({ x: 3 })])).toEqual({
      parts: [heart({ info: apple }), heart({ x: 2, info: cherry }), heart({ x: 3 })],
      notice: KEPT('りんご・さくらんぼ') + LOST('なし'),
    });
  });

  it('足した部品・動かした部品に説明が書かれていても、変えていない部品には残す', () => {
    const before = [heart({ info: apple }), heart({ x: 1, info: pear })];
    const cherry = { heading: 'さくらんぼ', text: '' };
    for (const first of [cherry, null]) {
      const { parts, notice } = keepPartInfo(before, [
        heart({ x: -1, info: first }),
        heart(),
        heart({ x: 1.2, info: pear }),
      ]);
      expect(parts.slice(1)).toEqual([heart({ info: apple }), heart({ x: 1.2, info: pear })]);
      expect(notice).toBe(KEPT('りんご'));
    }
    // 隣の場所までずらし、片方にだけ書いたとき、もう片方の説明を知らせる
    const next = [heart({ x: 1, info: apple }), heart({ x: 2 })];
    expect(keepPartInfo(before, next)).toEqual({ parts: next, notice: LOST('なし') });
  });

  it('ほかの部品の説明を写しても、元の部品・動かした部品の説明を取り違えない', () => {
    const before = [heart({ info: apple }), heart({ x: 1, info: pear }), heart({ x: 2 })];
    const copied = heart({ x: 2, info: pear });
    expect(keepPartInfo(before, [heart({ x: 1 }), copied])).toEqual({
      parts: [heart({ x: 1, info: pear }), copied],
      notice: KEPT('なし') + LOST('りんご'),
    });
    expect(keepPartInfo(before, [heart({ x: 0.5 }), heart({ x: 1 }), copied]).parts).toEqual([
      heart({ x: 0.5, info: apple }),
      heart({ x: 1, info: pear }),
      copied,
    ]);
    // 説明の無かった部品へ写した。説明のある部品は、少し動かしただけ
    for (const color of ['#FF0000', '#0000FF']) {
      const target = heart({ x: 1, info: apple });
      expect(
        keepPartInfo(
          [heart({ color, info: apple }), heart({ x: 1 })],
          [heart({ color, x: 0.3 }), target],
        ).parts,
      ).toEqual([heart({ color, x: 0.3, info: apple }), target]);
    }
  });

  it('説明のある部品に、ほかの部品と同じ説明を書いたときは、書き直したとみなして知らせない', () => {
    const next = [heart(), heart({ x: 1, info: apple })];
    expect(keepPartInfo([heart({ info: apple }), heart({ x: 1, info: pear })], next)).toEqual({
      parts: [heart({ info: apple }), heart({ x: 1, info: apple })],
      notice: KEPT('りんご'),
    });
  });

  it('1 つを直して 1 つを足しても・消しても、ほかの変えていない部品には残す', () => {
    const cherry = { heading: 'さくらんぼ', text: '' };
    const before = [
      heart({ info: apple }),
      heart({ x: 1, info: pear }),
      heart({ x: 2, info: cherry }),
    ];
    const recolored = heart({ color: '#0000FF' });
    const added = heart({ x: 3 });
    expect(keepPartInfo(before, [recolored, heart({ x: 1 }), heart({ x: 2 }), added])).toEqual({
      parts: [recolored, before[1], before[2], added],
      notice: KEPT('なし・さくらんぼ') + LOST('りんご'),
    });
    // 説明の無い部品を消し、先頭に足した
    expect(
      keepPartInfo([heart({ info: apple }), heart({ x: 1 })], [heart({ x: -3 }), heart()]).parts,
    ).toEqual([heart({ x: -3 }), heart({ info: apple })]);
    // 消した部品の説明を、足した部品へ付けない
    const next = [heart({ x: -1 }), heart({ x: 1.3, info: pear })];
    expect(keepPartInfo(before.slice(0, 2), next)).toEqual({ parts: next, notice: LOST('りんご') });
  });

  it('説明を書いて入れ替え、同じ形を足したときは、どちらも残っているので知らせない', () => {
    const next = [heart({ info: pear }), heart({ x: 1, info: apple }), heart({ x: 0.5 })];
    expect(keepPartInfo([heart({ info: apple }), heart({ x: 1, info: pear })], next)).toEqual({
      parts: next,
      notice: '',
    });
  });

  it('2 つの説明が外れ、新しい説明が 1 つだけ書かれたときは、どちらも知らせる', () => {
    const next = [heart({ x: 5, info: { heading: '新しい', text: '' } })];
    expect(keepPartInfo([heart({ info: apple }), heart({ x: 1, info: pear })], next)).toEqual({
      parts: next,
      notice: LOST('りんご・なし'),
    });
  });

  it('ずらしたうえに大きさも変えた部品には、並びがずれていれば付けない', () => {
    const next = [heart({ x: 1 }), heart({ x: 2, size: 1 })];
    expect(keepPartInfo([heart({ info: apple }), heart({ x: 1, info: pear })], next)).toEqual({
      parts: [heart({ x: 1, info: pear }), heart({ x: 2, size: 1 })],
      notice: KEPT('なし') + LOST('りんご'),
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
      parts: [heart({ x: 1 }), heart({ x: 2 })],
      notice: LOST('りんご・なし・さくらんぼ'),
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
