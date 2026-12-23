import { describe, expect, it } from 'vitest';
import { countText, nextInOrder, orderedLabel, walkFinds } from '../../../runtime/ar360.js';
import { editConfig } from '../../../test/editConfig';
import { type Ar360Config, keepOmitted, keptNotice, parseAr360Config } from './config';
import { sameConfig } from './editing';
import { renderAr360Page } from './page';

const base = editConfig.objects[0] as Ar360Config['objects'][number];
const objects = ['入口', '展示室', ''].map((label) => ({ ...base, label }));

function withOrder(findOrder?: boolean, patch: Partial<Ar360Config> = {}): Ar360Config {
  return {
    ...editConfig,
    objects,
    ui: { ...editConfig.ui, counter: 'top' },
    ...patch,
    features: {
      ...editConfig.features,
      findGame: true,
      ...patch.features,
      ...(findOrder !== undefined && { findOrder }),
    },
  };
}
const OFF = { features: { ...editConfig.features, findGame: false }, ui: editConfig.ui };
const DECOYS = { objects: objects.map((o, i) => (i === 1 ? { ...o, decoy: true } : o)) };
const errorsOf = (value: unknown) => {
  const result = parseAr360Config(value);
  return result.ok ? [] : result.errors;
};

describe('見つける順番の設定（find-game-order.md の R1・R9・R10・R11）', () => {
  it('真偽値だけを受け付け、見つけるゲームが OFF でも断らない', () => {
    for (const config of [withOrder(true), withOrder(false), withOrder(true, OFF)]) {
      expect(parseAr360Config(config)).toEqual({ ok: true, config });
    }
    const yes = { ...withOrder(), features: { ...withOrder().features, findOrder: 'yes' } };
    expect(errorsOf(yes)).toEqual(['features.findOrder: boolean にしてください']);
  });

  it('はずれのある見つけるゲームでは断る（見つけるゲームが OFF・順番が OFF なら通す）', () => {
    expect(errorsOf(withOrder(true, DECOYS))).toEqual([
      'features.findOrder: はずれのある見つけるゲームでは、見つける順番を決められません。はずれ（decoy）をやめるか、順番（findOrder）を false にしてください',
    ]);
    expect(errorsOf(withOrder(false, DECOYS))).toEqual([]);
    expect(errorsOf(withOrder(true, { ...OFF, ...DECOYS }))).toEqual([]);
  });

  it('省いた書き出しでは前の値を残し、やめ方を伝える', () => {
    expect(keepOmitted(withOrder(true), withOrder())).toEqual(withOrder(true));
    expect(keptNotice(withOrder(true), withOrder())).toBe(
      'features.findOrder（true）は書かれていなかったので、前の値を残しました。どの順でも見つかるように戻すときは features.findOrder に false を書いてください。',
    );
  });

  it('書いた値はそのまま使い、前が OFF なら伝えない', () => {
    expect(keepOmitted(withOrder(true), withOrder(false))).toEqual(withOrder(false));
    expect(keptNotice(withOrder(true), withOrder(false))).toBe('');
    expect(keptNotice(withOrder(false), withOrder())).toBe('');
    expect(keptNotice(withOrder(), withOrder())).toBe('');
  });

  it('見つけるゲームを OFF にした・はずれを混ぜた書き出しでは引き継がない', () => {
    for (const next of [withOrder(undefined, OFF), withOrder(undefined, DECOYS)]) {
      expect(keepOmitted(withOrder(true), next)).toEqual(next);
      expect(keptNotice(withOrder(true), next)).toBe('');
    }
  });

  it('「設定に無い」と false は、変えていない扱いにする', () => {
    expect(sameConfig(withOrder(), withOrder(false))).toBe(true);
    expect(sameConfig(withOrder(), withOrder(true))).toBe(false);
  });
});

describe('見つける順番のページ（R5・R8）', () => {
  const page = (config: Ar360Config) =>
    new DOMParser().parseFromString(renderAr360Page(config), 'text/html');
  const howTo: Partial<Ar360Config> = {
    lp: {
      ...editConfig.lp,
      blocks: [{ type: 'howTo' }, { type: 'button', text: '始める' }],
    },
  };

  it('見つけた数の 2 行目に、最初に探す物を出す', () => {
    const text = (config: Ar360Config) => page(config).getElementById('count')?.textContent;
    expect(text(withOrder(true))).toBe('見つけた 0 / 3\n次は 1. 入口');
    expect(text(withOrder(true, { objects: objects.slice(2) }))).toBe('見つけた 0 / 1\n次は 1');
    expect(text(withOrder(false))).toBe('見つけた 0 / 3');
    expect(text(withOrder())).toBe('見つけた 0 / 3');
    // 編集画面で見つけるゲームを OFF にしただけの間
    expect(text(withOrder(true, { ...OFF, ui: { ...OFF.ui, counter: 'top' } }))).toBe(
      '見つけた 0 / 3',
    );
  });

  it('始めの表示は、体験中の表示と同じ文にする', () => {
    for (const label of ['入口', '']) {
      const text = page(withOrder(true, { objects: [{ ...base, label }] })).getElementById('count');
      expect(text?.textContent).toBe(countText(0, 1, { coveredText: orderedLabel(label, 0) }));
    }
  });

  it('編集画面ではずれと順番の両方を選んでいる間は、順番の文を出さない（ラベルの番号と同じ）', () => {
    const doc = page(withOrder(true, { ...howTo, ...DECOYS }));
    expect(doc.getElementById('count')?.textContent).toBe('見つけた 0 / 2');
    expect(doc.querySelector('#start .small')?.textContent).not.toContain('番号の順');
  });

  it('ラベルの記号は文字のまま出す', () => {
    const count = page(withOrder(true, { objects: [{ ...base, label: '<b>&' }] })).getElementById(
      'count',
    );
    expect(count?.textContent).toBe('見つけた 0 / 1\n次は 1. <b>&');
  });

  it('操作説明に、番号の順に見つけることを書く', () => {
    const text = (config: Ar360Config) => page(config).querySelector('#start .small')?.textContent;
    expect(text(withOrder(true, howTo))).toContain(
      '「許可」を選んでください。番号の順に見つけていきます。画面の中央で見つめ続けるか、',
    );
    expect(text(withOrder(false, howTo))).not.toContain('番号の順');
    expect(text(withOrder(true, { ...howTo, ...OFF }))).not.toContain('番号の順');
  });
});

describe('見つける順番のランタイム（R2・R3・R5）', () => {
  it('ラベルの頭に番号を付ける。ラベルが無ければ番号だけ', () => {
    expect(orderedLabel('入口', 0)).toBe('1. 入口');
    expect(orderedLabel('', 11)).toBe('12');
  });

  it('次の物は、まだ見つけていない先頭の物。全部見つけたら null', () => {
    const items = [{ found: true }, { found: false }, { found: false }];
    expect(nextInOrder(items)).toBe(items[1]);
    expect(nextInOrder([{ found: false }, { found: true }])).toEqual({ found: false });
    expect(nextInOrder([{ found: true }])).toBeNull();
  });

  it('見つけた数の文は、次の物があるときだけ 2 行にする', () => {
    expect(countText(1, 3, { coveredText: '2. 展示室' })).toBe('見つけた 1 / 3\n次は 2. 展示室');
    expect(countText(3, 3, null)).toBe('見つけた 3 / 3');
  });

  it('歩いて見つかるのは、順番が来てから近づいた物だけ。順番の前から近くにいた物は見つからない', () => {
    const finds = (near: boolean, wasNear: boolean, ordered: boolean, isNext: boolean) =>
      walkFinds({ near, wasNear, ordered, isNext });
    expect(finds(true, false, true, true)).toBe(true);
    expect(finds(true, true, true, true)).toBe(false);
    expect(finds(true, false, true, false)).toBe(false);
    expect(finds(false, false, true, true)).toBe(false);
    // 順番の無いゲームは、近くにいれば見つかる
    expect(finds(true, true, false, false)).toBe(true);
    expect(finds(false, true, false, false)).toBe(false);
  });
});
