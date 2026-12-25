import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import type { Ar360Config } from '../ar360/config';
import { objectRequests, pointsByOrder } from './objectRequests';
import { SYSTEM_PROMPT } from './prompt';

type Item = Ar360Config['objects'][number];

/** 3 番目だけを item にした設定 */
const withThird = (item: Partial<Item>, count = 3): Ar360Config => ({
  ...editConfig,
  objects: Array.from({ length: count }, (_, i) => ({
    shape: 'star' as const,
    color: '#ff0000',
    label: '',
    ...(i === count - 1 ? item : {}),
  })),
});
const labels = (config: Ar360Config, index = config.objects.length - 1) =>
  objectRequests(config, index)?.requests.map((r) => r.label);

describe('objectRequests（chat-point-object.md）', () => {
  it('ラベルのある物は、名前と順番の両方で指す文にする（R2〜R4）', () => {
    const info = { heading: '蜜', text: '' };
    expect(objectRequests(withThird({ label: 'りんご', info }), 2)).toEqual({
      title: '「りんご」を直す',
      requests: [
        {
          label: '色を変える',
          text: '「りんご」（3 番目の物）の色を変えたいです。合う色の候補を見せてください。',
        },
        {
          label: '形を変える',
          text: '「りんご」（3 番目の物）の形を変えたいです。合う形の候補を見せてください。',
        },
        {
          label: '大きくする',
          text: '「りんご」（3 番目の物）を、いまより大きくしてください。',
        },
        {
          label: '小さくする',
          text: '「りんご」（3 番目の物）を、いまより小さくしてください。',
        },
        {
          label: '動きを変える',
          text: '「りんご」（3 番目の物）の揺れ方を変えたいです。合う動きの候補を見せてください。',
        },
        {
          label: '名前を変える',
          text: '「りんご」（3 番目の物）の名前を変えたいです。新しい名前は、',
        },
        {
          label: '説明を変える',
          text: '「りんご」（3 番目の物）を押すと出る説明を変えたいです。伝えたいことは、',
        },
        {
          label: 'この物を消す',
          text: '「りんご」（3 番目の物）を消してください。ほかの物はそのままにしてください。',
        },
      ],
    });
  });

  it('ラベルも説明も無い物は、順番と形の名前で指し、付ける案にする（R2・R4）', () => {
    for (const item of [{ label: '' }, { label: ' ', info: null }]) {
      const asked = objectRequests(withThird(item), 2);
      expect(asked?.title).toBe('3 番目の物（星）を直す');
      expect(asked?.requests[0]?.text).toBe(
        '3 番目の物（星）の色を変えたいです。合う色の候補を見せてください。',
      );
      expect(asked?.requests.slice(5, 7)).toEqual([
        { label: '名前を付ける', text: '3 番目の物（星）に、名前を付けたいです。名前は、' },
        {
          label: '説明を付ける',
          text: '3 番目の物（星）を押すと、説明が出るようにしてください。伝えたいことは、',
        },
      ]);
    }
  });

  it.each([
    [3, false, true],
    [2.9, true, true],
    [0.2, true, false],
    [0.3, true, true],
    [undefined, true, true],
  ])('大きさ %s では、上限・下限を超える案を出さない（R4）', (scale, bigger, smaller) => {
    const shown = labels(withThird({ scale }));
    expect(shown?.includes('大きくする')).toBe(bigger);
    expect(shown?.includes('小さくする')).toBe(smaller);
  });

  it('物が 1 つだけなら、消す案を出さない。2 つなら出す（R4）', () => {
    expect(labels(withThird({}, 1))).not.toContain('この物を消す');
    expect(labels(withThird({}, 2))).toContain('この物を消す');
  });

  it('見つけるゲームで、探す物が残り 1 つなら、それを消す案を出さない（R4）', () => {
    const game = (decoys: boolean[], findGame = true): Ar360Config => ({
      ...withThird({}),
      objects: withThird({}).objects.map((o, i) => ({ ...o, decoy: decoys[i] })),
      features: { ...editConfig.features, findGame },
    });
    const removes = (config: Ar360Config, index: number) =>
      labels(config, index)?.includes('この物を消す');
    expect(removes(game([false, true, true]), 0)).toBe(false);
    expect(removes(game([false, true, true]), 1)).toBe(true);
    expect(removes(game([false, false, true]), 0)).toBe(true);
    expect(removes(game([false, true, true], false), 0)).toBe(true);
  });

  it.each([3, -1, 0.5, Number.NaN, '1', null, undefined])(
    '物を指していない番号 %s は null（R8）',
    (index) => {
      expect(objectRequests(withThird({}), index)).toBeNull();
    },
  );

  it('画像トラッキングと、まだ設定が無いときは null', () => {
    expect(objectRequests(null, 0)).toBeNull();
    expect(objectRequests(itConfig, 0)).toBeNull();
  });

  it('すべての案の文を「順番で物を指す文」と見分け、関係の無い文は見分けない（R5）', () => {
    for (const label of ['', 'りんご']) {
      const texts = objectRequests(withThird({ label }), 2)?.requests.map((r) => r.text) ?? [];
      expect(texts).not.toEqual([]);
      expect(texts.filter((text) => !pointsByOrder(text))).toEqual([]);
    }
    expect(pointsByOrder('3番目の物を赤く')).toBe(true);
    expect(pointsByOrder('３番目の物を赤く')).toBe(true);
    for (const text of [
      '',
      '背景を海に',
      '物を 3 個に',
      '2 番目の案で',
      'ページの 2 番目の見出しを赤く',
    ])
      expect(pointsByOrder(text)).toBe(false);
  });

  it('Claude への指示に、文と同じ書き方の例と、何番目かの数え方がある（R9）', () => {
    const rule = SYSTEM_PROMPT.split('\n').find((line) => line.includes('「3 番目の物（星）」'));
    expect(rule).toContain('「「りんご」（3 番目の物）」');
    expect(rule).toContain('objects に書いた順の 3 番目');
  });
});
