import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import type { Ar360Config } from '../ar360/config';
import type { Question } from '../projects/types';
import { tellSeason } from './seasonNotice';

const ask = (value: string): Question => ({
  id: 'q1',
  text: 'どの季節に合わせますか？',
  options: [
    { label: 'クリスマス', value },
    { label: 'おまかせ', value: 'any' },
  ],
  multiple: false,
  allowText: true,
  image: false,
});
const withLp = (background: Ar360Config['lp']['background']): Ar360Config => ({
  ...editConfig,
  lp: { ...editConfig.lp, background },
});
const plain = withLp({ type: 'solid', color: '#FFFFFF' });

describe('季節・行事を選ぶ質問に、サーバーが足す文（season-choice-samples.md の R5）', () => {
  it('360 度では、季節に合う音も流れることを足す', () => {
    for (const config of [plain, null]) {
      expect(tellSeason(ask('season-christmas'), config)).toEqual({
        ...ask('season-christmas'),
        text: 'どの季節に合わせますか？ 季節に合う音も流れます。',
      });
    }
  });

  it('LP の背景が体験の景色なら、開始画面の背景も変わることを足す', () => {
    for (const background of [
      { type: 'blurredPanorama' },
      { type: 'turningPanorama', dim: 0.4 },
    ] as Ar360Config['lp']['background'][]) {
      expect(tellSeason(ask('season-christmas'), withLp(background)).text).toBe(
        'どの季節に合わせますか？ 季節に合う音も流れます。開始画面の背景も、同じ景色に変わります。',
      );
    }
  });

  it('画像トラッキングでは、絵が例であることも足す（LP の背景は変わらない）', () => {
    const lp = { ...itConfig.lp, background: { type: 'blurredPanorama' as const } };
    expect(tellSeason(ask('partseason-christmas'), { ...itConfig, lp }).text).toBe(
      'どの季節に合わせますか？ 季節に合う音も流れます。絵は演出の例で、かざす画像は変わりません。',
    );
  });

  it('ほかの質問は変えない', () => {
    for (const value of ['season-moon', 'christmas', 'look-christmas']) {
      const question = ask(value);
      expect(tellSeason(question, plain)).toBe(question);
    }
  });
});
