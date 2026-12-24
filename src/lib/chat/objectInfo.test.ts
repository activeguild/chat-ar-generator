import { describe, expect, it } from 'vitest';
import type { Ar360Config } from '../ar360/config';
import { keepObjectInfo, lostByKind } from './objectInfo';

type ObjectSpec = Ar360Config['objects'][number];
const make = (label: string, patch: Partial<ObjectSpec> = {}): ObjectSpec => ({
  shape: 'sphere',
  color: '#ff0000',
  label,
  ...patch,
});
const MOON = { heading: '月のランプ', text: '月面の明かり' };
const STAR = { heading: '星', text: '' };
const KEPT = (names: string) =>
  `objects の info は書かれていなかったので、前の説明を残しました（${names}）。やめるときは、その物の info に null を書いてください。`;
const LOST = (names: string) =>
  `前の説明（${names}）は、付いていた物が無くなったか、どの物のものか決められないので外れました。残すときは、その物に info を書いて、もう一度書き出してください。`;

describe('keepObjectInfo（ar360-tap-info.md の R9）', () => {
  it('ラベルが同じ物が 1 つずつなら、色・形・順番が変わっても前の説明を残して知らせる', () => {
    const before = [make('月', { info: MOON }), make('星')];
    const moon = make('月', { shape: 'heart', color: '#00FF00' });
    expect(keepObjectInfo(before, [make('星'), moon])).toEqual({
      objects: [make('星'), { ...moon, info: MOON }],
      notice: KEPT('月のランプ'),
    });
  });

  it('ラベルの無い物・ラベルの重なる物は、並びも設定も同じときだけ残す（色の大文字・小文字は区別しない）', () => {
    for (const label of ['', '月']) {
      const before = [make(label, { info: MOON }), make(label, { info: STAR })];
      const { objects, notice } = keepObjectInfo(before, [
        make(label, { color: '#FF0000' }),
        make(label),
      ]);
      expect(objects.map((o) => o.info)).toEqual([MOON, STAR]);
      expect(notice).toBe(KEPT('月のランプ・星'));
    }
  });

  it('ラベルの無い物の色を入れ替えたら、どちらにも付けずに知らせる', () => {
    const blue = { color: '#0000FF' };
    const before = [make('', { info: MOON }), make('', { ...blue, info: STAR })];
    const after = [make('', blue), make('')];
    expect(keepObjectInfo(before, after)).toEqual({
      objects: after,
      notice: LOST('月のランプ・星'),
    });
  });

  it('ラベルを変えた・物が無くなったら、外れたことを知らせる', () => {
    const before = [make('月', { info: MOON })];
    for (const after of [[make('太陽')], [make('太陽'), make('星')]]) {
      expect(keepObjectInfo(before, after)).toEqual({
        objects: after,
        notice: LOST('月のランプ'),
      });
    }
  });

  it('null なら項目ごと消し、書いた説明はそのまま使う。どちらも知らせない', () => {
    const before = [make('月', { info: MOON })];
    expect(keepObjectInfo(before, [make('月', { info: null })])).toEqual({
      objects: [make('月')],
      notice: '',
    });
    const rewritten = [make('月', { info: STAR })];
    expect(keepObjectInfo(before, rewritten)).toEqual({ objects: rewritten, notice: '' });
    // 名前を変えた物に、同じ説明を書き直した
    const renamed = [make('太陽', { info: { ...MOON } })];
    expect(keepObjectInfo(before, renamed)).toEqual({ objects: renamed, notice: '' });
  });

  it('前の設定が無ければ、何も足さない', () => {
    expect(keepObjectInfo([], [make('月')])).toEqual({ objects: [make('月')], notice: '' });
  });

  it('同じ説明の付いた物が 2 つあり、片方だけ外れたら、残った分と別に知らせる', () => {
    const before = [make('木', { info: MOON }), make('木', { info: { ...MOON } })];
    const { objects, notice } = keepObjectInfo(before, [
      make('木', { color: '#00FF00' }),
      make('木'),
    ]);
    expect(objects.map((o) => o.info)).toEqual([undefined, MOON]);
    expect(notice).toBe(KEPT('月のランプ') + LOST('月のランプ'));
  });

  it('省ける設定は、書いた既定の値と区別しない', () => {
    const defaults = {
      spin: true,
      scale: 1,
      height: 0,
      rotation: { x: 0, y: 0, z: 0 },
      glow: false,
      decoy: false,
      motion: 'float',
    } as const;
    const before = [make('', { ...defaults, info: MOON })];
    expect(keepObjectInfo(before, [make('')]).objects).toEqual([make('', { info: MOON })]);
    const changed = keepObjectInfo(before, [make('', { spin: false })]);
    expect(changed.notice).toBe(LOST('月のランプ'));
  });

  it('同じ場所の物の名前や色を変え、説明をやめた・書き直したなら、外れたとは知らせない', () => {
    const before = [make('月', { info: MOON }), make('星')];
    for (const info of [null, { heading: '太陽', text: '' }]) {
      expect(keepObjectInfo(before, [make('太陽', { info }), make('星')]).notice).toBe('');
      const blue = make('', { color: '#0000FF', info });
      expect(keepObjectInfo([make('', { info: MOON })], [blue]).notice).toBe('');
    }
  });

  it('同じ場所に説明が書かれていても、別の物の行き先かもしれなければ知らせる', () => {
    const blue = { color: '#0000FF' };
    const green = { color: '#00FF00' };
    const before = [make('', { info: MOON }), make('', { ...blue, info: STAR })];
    // 入れ替えて、片方だけをやめた
    const swapped = keepObjectInfo(before, [make('', { ...blue, info: null }), make('')]);
    expect(swapped.notice).toBe(LOST('月のランプ・星'));
    // もう片方の説明を写しただけで、書き直してはいない
    const copied = [make('', { ...green, info: STAR }), make('', { ...green, scale: 2 })];
    expect(keepObjectInfo(before, copied).notice).toBe(LOST('月のランプ'));
    // 並び替えて、別の物が来た
    const named = [make('月', { info: MOON }), make('星')];
    const moved = keepObjectInfo(named, [make('星', { info: STAR }), make('太陽')]);
    expect(moved.notice).toBe(LOST('月のランプ'));
    // 名前を変えて場所も動かした物が、説明を省いている
    for (const info of [null, { heading: '入口', text: '' }]) {
      const renamed = keepObjectInfo(named, [make('入口', { info }), make('月の灯り')]);
      expect(renamed.notice).toBe(LOST('月のランプ'));
    }
    // 見た目もラベルも同じ物が、説明を省いて残っている
    const twins = [make('木', { info: MOON }), make('木')];
    const left = keepObjectInfo(twins, [make('岩', { info: null }), make('木')]);
    expect(left.notice).toBe(LOST('月のランプ'));
    // 数が変わると、同じ場所が同じ物とは限らない
    const fewer = keepObjectInfo(named, [make('太陽', { info: null })]);
    expect(fewer.notice).toBe(LOST('月のランプ'));
  });

  it('同じ説明の片方をやめたら、もう片方が外れたことだけを知らせる', () => {
    const before = [make('月', { info: MOON }), make('木', { info: { ...MOON } })];
    const { notice } = keepObjectInfo(before, [make('月', { info: null }), make('太陽')]);
    expect(notice).toBe(LOST('月のランプ'));
  });
});

const KEPT_LOT = (names: string) =>
  `くじのほかの結果（info の others）は書かれていなかったので、前の結果を残しました（${names}）。やめるときは、その物の info の others に null を書いてください。`;
const LOST_LOT = (names: string) =>
  `前のくじの結果（${names}）は、いまの設定から外れています。わざとやめた・書き直したのなら、このままでかまいません。残すときは、くじにする物の info の heading・text と others に書いて、もう一度書き出してください。`;

describe('keepObjectInfo のくじ（ar360-tap-lot.md の R7）', () => {
  const others = [{ heading: '中吉', text: '' }];
  const GOOD = { heading: '大吉', text: 'よい年になります' };
  const LOT = { ...GOOD, others };
  const before = [make('おみくじ', { info: LOT })];

  it('info ごと省けば、ほかの結果も一緒に残す', () => {
    expect(keepObjectInfo(before, [make('おみくじ')])).toEqual({
      objects: before,
      notice: KEPT('大吉'),
    });
  });

  it('見出しと文を書いて others だけを省いたら、前の結果を残して知らせる', () => {
    const info = { heading: '超大吉', text: '' };
    expect(keepObjectInfo(before, [make('おみくじ', { info })])).toEqual({
      objects: [make('おみくじ', { info: { ...info, others } })],
      notice: KEPT_LOT('超大吉'),
    });
  });

  it('others に null を書けばやめ、新しい結果を書けばそれにする。どちらも知らせない', () => {
    const stopped = [make('おみくじ', { info: { ...GOOD, others: null } })];
    const plain = [make('おみくじ', { info: GOOD })];
    expect(keepObjectInfo(before, stopped)).toEqual({ objects: plain, notice: '' });
    // 前の設定が無くても、null は設定に残さない
    expect(keepObjectInfo([], stopped)).toEqual({ objects: plain, notice: '' });
    const next = [make('おみくじ', { info: { ...GOOD, others: [{ heading: '凶', text: '' }] } })];
    expect(keepObjectInfo(before, next)).toEqual({ objects: next, notice: '' });
  });

  it('くじでない説明を書き直しても、知らせない', () => {
    const next = [make('月', { info: GOOD })];
    expect(keepObjectInfo([make('月', { info: MOON })], next)).toEqual({
      objects: next,
      notice: '',
    });
  });

  it('ラベルを変えた物のくじは、わざとかを推し量らずに、外れた結果だけを知らせる', () => {
    const run = (info: ObjectSpec['info']) =>
      keepObjectInfo(before, [make('運試し', { info })]).notice;
    const renamed = [make('運試し', { info: GOOD })];
    expect(keepObjectInfo(before, renamed)).toEqual({ objects: renamed, notice: LOST_LOT('中吉') });
    expect(run({ ...GOOD, others: null })).toBe(LOST_LOT('中吉'));
    expect(run(undefined)).toBe(LOST_LOT('大吉・中吉'));
    expect(run(null)).toBe(LOST_LOT('大吉・中吉'));
    expect(run({ heading: '超大吉', text: '' })).toBe(LOST_LOT('大吉・中吉'));
    expect(run({ heading: '超大吉', text: '', others })).toBe(LOST_LOT('大吉'));
    expect(keepObjectInfo(before, []).notice).toBe(LOST_LOT('大吉・中吉'));
    // 書き写した・足した・並べ替えた
    expect(run(LOT)).toBe('');
    expect(run({ ...GOOD, others: [STAR, ...others] })).toBe('');
    expect(run({ heading: '中吉', text: '', others: [GOOD] })).toBe('');
  });

  describe('同じ文の説明・結果が別の物にあっても、数を合わせて取り違えない', () => {
    const star = make('星', { info: GOOD });
    const lot = make('おみくじ', { info: LOT });
    const more = { ...GOOD, others: [...others, STAR] };
    const second = { heading: '吉', text: '', others };
    it.each<[string, ObjectSpec[], ObjectSpec[], string]>([
      [
        'ラベルと順番を変えて、どちらも書き写した',
        [star, lot],
        [make('運試し', { info: LOT }), make('月', { info: GOOD })],
        '',
      ],
      [
        'くじだけを写し、星の説明が外れた',
        [star, lot],
        [make('運試し', { info: LOT })],
        LOST('大吉'),
      ],
      [
        '星の説明が外れ、おみくじは結果を足しただけ',
        [star, lot],
        [make('月'), make('おみくじ', { info: more })],
        LOST('大吉'),
      ],
      [
        '星の説明を月に写し、くじは無くなった',
        [star, lot],
        [make('月', { info: GOOD })],
        LOST_LOT('大吉・中吉'),
      ],
      [
        '星を書き直してその説明を月に写し、くじは無くなった',
        [star, lot],
        [make('太陽', { info: MOON }), make('月', { info: GOOD })],
        LOST_LOT('大吉・中吉'),
      ],
      [
        '星の説明を月へ移し、くじは無くなった',
        [star, lot],
        [make('星', { info: MOON }), make('月', { info: GOOD })],
        LOST_LOT('大吉・中吉'),
      ],
      [
        '星はそのままで、くじの 1 つ目の結果だけを月に写した',
        [star, lot],
        [star, make('月', { info: GOOD })],
        LOST_LOT('中吉'),
      ],
      [
        'くじの 1 つ目の結果だけを、くじでない説明に写した',
        [lot],
        [make('月', { info: GOOD }), make('岩')],
        LOST_LOT('中吉'),
      ],
      [
        '月で null を書き、運試しで書き忘れた',
        [star, lot],
        [make('月', { info: { ...GOOD, others: null } }), make('運試し', { info: GOOD })],
        LOST_LOT('中吉'),
      ],
      [
        'くじが無くなり、ほかの結果が同じ別のくじは見出しだけを直した',
        [lot, make('B', { info: second })],
        [make('B', { info: { ...second, heading: '末吉' } })],
        LOST_LOT('大吉・中吉'),
      ],
      [
        '片方のくじが無くなり、もう片方はラベルを変えた',
        [lot, make('B', { info: second })],
        [make('運試し', { info: second })],
        LOST_LOT('大吉・中吉'),
      ],
      [
        '星の説明を、くじの 1 つ目の結果にまとめた',
        [make('星', { info: STAR }), lot],
        [make('運試し', { info: { ...STAR, others } })],
        LOST_LOT('大吉'),
      ],
      [
        '月の説明を、同じ見出しで始まる新しいくじに書き直した',
        [lot, make('月', { info: MOON })],
        [lot, make('B', { info: more })],
        '',
      ],
    ])('%s', (_, old, next, notice) => {
      expect(keepObjectInfo(old, next).notice).toBe(notice);
    });
  });

  it('ほかの物の説明を写しただけなら、others を省いても null でも、書き直しとはみなさない', () => {
    const other = { heading: '入口', text: '' };
    const run = (y: ObjectSpec['info'], p: ObjectSpec['info']) =>
      keepObjectInfo(
        [make('x', { info: MOON }), make('y', { info: y })],
        [make('p', { info: p }), make('q', { info: other })],
      ).notice;
    expect(run(STAR, STAR)).toBe(LOST('月のランプ'));
    expect(run(STAR, { ...STAR, others: null })).toBe(LOST('月のランプ'));
    expect(run(LOT, GOOD)).toBe(LOST('月のランプ') + LOST_LOT('中吉'));
  });

  it('自分の説明に null を付けて書いた物を、ほかで外れた同じ文の説明と取り違えない', () => {
    const twins = [make('月', { info: MOON }), make('木', { info: { ...MOON } })];
    const after = [make('月', { info: { ...MOON, others: null } }), make('太陽')];
    expect(keepObjectInfo(twins, after).notice).toBe(LOST('月のランプ'));
  });
});

const BY_KIND = (names: string) =>
  `AR の種類が変わったので、前の説明（${names}）は残していません。残すときは、付ける物の info に書いて、もう一度書き出してください。`;

describe('lostByKind（AR の種類を変えたとき）', () => {
  it('書き出した設定に無い説明を知らせ、書き写した説明は知らせない', () => {
    const before = [{ info: MOON }, { info: STAR }, {}, { info: null }];
    expect(lostByKind(before, [{ info: { ...STAR } }])).toBe(BY_KIND('月のランプ'));
    expect(lostByKind(before, [])).toBe(BY_KIND('月のランプ・星'));
    expect(lostByKind(before, before)).toBe('');
    expect(lostByKind([{ info: MOON }, { info: MOON }], [{ info: MOON }])).toBe(
      BY_KIND('月のランプ'),
    );
  });

  it('くじは画像トラッキングに残せないことを、書き写した見出しと文とは分けて知らせる（ar360-tap-lot.md の R7）', () => {
    const lot = { info: { ...MOON, others: [STAR] } };
    const dropped =
      '画像トラッキングではくじを使えないので、前のくじ（月のランプ）は、押すたびに結果が変わるものではなくなりました。ユーザーに伝えてください。';
    expect(lostByKind([lot], [{ info: MOON }])).toBe(dropped);
    expect(lostByKind([lot], [])).toBe(BY_KIND('月のランプ') + dropped);
    // 画像トラッキングの説明を写して、360 度でくじにした・null を書いた
    expect(lostByKind([{ info: MOON }], [lot])).toBe('');
    expect(lostByKind([{ info: MOON }], [{ info: { ...MOON, others: null } }])).toBe('');
  });
});
