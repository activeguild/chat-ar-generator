import { describe, expect, it } from 'vitest';
import { editConfig, editUploads } from '../../../test/editConfig';
import type { Ar360Config } from './config';
import { draftErrors } from './editing';
import { changeFeatures, type HiddenUi } from './featureUi';

type Features = Ar360Config['features'];
type Ui = Ar360Config['ui'];

const configOf = (features: Partial<Features>, ui: Partial<Ui>): Ar360Config => ({
  ...editConfig,
  features: { ...editConfig.features, ...features },
  ui: { ...editConfig.ui, ...ui },
});
const errorsOf = (config: Ar360Config) => draftErrors(config, editUploads, []);

/** 続けて機能を変え、最後の設定を返す */
function change(config: Ar360Config, ...patches: Partial<Features>[]): Ar360Config {
  let state: { config: Ar360Config; hidden: HiddenUi } = { config, hidden: {} };
  for (const patch of patches) state = changeFeatures(state.config, patch, state.hidden);
  return state.config;
}

describe('changeFeatures（docs/specs/editor-feature-off.md）', () => {
  it('R1: 見つけるゲームを OFF にすると、見つけた数と照準だけを出さなくする', () => {
    const before = configOf(
      { findGame: true },
      { counter: 'top', reticle: true, compass: 'top', photo: 'bottom' },
    );
    const after = change(before, { findGame: false });
    expect(after).toEqual(
      configOf(
        { findGame: false },
        { counter: 'none', reticle: false, compass: 'top', photo: 'bottom' },
      ),
    );
    expect(errorsOf(after)).toEqual([]);
  });

  it.each<[string, Partial<Features>, Partial<Features>]>([
    ['花火', { fireworks: true }, { fireworks: false }],
    ['立体音響', { spatialAudio: true }, { spatialAudio: false }],
    ['環境音', { ambientSound: 'waves' }, { ambientSound: 'none' }],
    ['押したときの音', { tapSound: 'bell' }, { tapSound: 'none' }],
    ['クリアの音', { findGame: true, clearSound: 'fanfare' }, { clearSound: 'none' }],
    ['見つけるゲーム', { findGame: true, clearSound: 'fanfare' }, { findGame: false }],
  ])('R2: 音の出る物が%sだけのとき、OFF にすると音のボタンも出さなくする', (_, on, off) => {
    const before = configOf(on, { sound: 'bottom' });
    expect(errorsOf(before)).toEqual([]);
    const after = change(before, off);
    expect(after.ui.sound).toBe('none');
    expect(errorsOf(after)).toEqual([]);
  });

  it('R2: ほかに音が残っていれば音のボタンを変えず、最後の 1 つが無くなったら出さなくする', () => {
    const before = configOf({ fireworks: true, ambientSound: 'waves' }, { sound: 'bottom' });
    expect(change(before, { fireworks: false }).ui.sound).toBe('bottom');
    expect(change(before, { fireworks: false }, { ambientSound: 'none' }).ui.sound).toBe('none');
  });

  it('R3: ON に戻すと、片付けた物が元の場所に戻る', () => {
    const game = configOf({ findGame: true }, { counter: 'top', reticle: true });
    expect(change(game, { findGame: false }, { findGame: true })).toEqual(game);
    const waves = configOf({ ambientSound: 'waves' }, { sound: 'top' });
    expect(change(waves, { ambientSound: 'none' }, { ambientSound: 'rain' })).toEqual(
      configOf({ ambientSound: 'rain' }, { sound: 'top' }),
    );
  });

  it('R3: もともと出していない物は、ON に戻しても・初めて ON にしても出さない', () => {
    const game = configOf({ findGame: true }, {});
    expect(change(game, { findGame: false }, { findGame: true })).toEqual(game);
    expect(change(editConfig, { findGame: true, fireworks: true }).ui).toEqual(editConfig.ui);
  });

  it('R3: 選び直してある物は、覚えていた場所で上書きしない', () => {
    const { config, hidden } = changeFeatures(
      configOf({ findGame: true, fireworks: true }, { counter: 'top', sound: 'top' }),
      { findGame: false, fireworks: false },
      {},
    );
    expect(hidden).toEqual({ counter: 'top', reticle: false, sound: 'top' });
    const chosen = { ...config, ui: { ...config.ui, counter: 'bottom', sound: 'bottom' } as Ui };
    const back = changeFeatures(chosen, { findGame: true, fireworks: true }, hidden);
    expect(back.config.ui).toMatchObject({ counter: 'bottom', sound: 'bottom', reticle: false });
    expect(back.hidden).toEqual({});
  });

  it('R3: 次に OFF にしたときは、そのときの場所を覚え直す（前に覚えた場所へ戻さない）', () => {
    const none = configOf({ findGame: true }, {});
    const off = changeFeatures(none, { findGame: false }, { counter: 'top', reticle: true });
    expect(changeFeatures(off.config, { findGame: true }, off.hidden).config).toEqual(none);
  });

  it('R5: 音が無いのに出してある音のボタンは、音に関わらない切り替えで変えない', () => {
    const before = configOf({}, { sound: 'bottom' });
    expect(change(before, { findGame: true }, { findGame: false }).ui.sound).toBe('bottom');
  });

  it('R6: 見つけるゲームを OFF にしても、クリアのメッセージは残す', () => {
    const completion = { type: 'message', heading: 'クリア', text: '景品あり' } as const;
    const after = change(configOf({ findGame: true, completion }, { counter: 'top' }), {
      findGame: false,
    });
    expect(after.features.completion).toEqual(completion);
    expect(errorsOf(after)).toEqual([
      'features.completion: クリアのメッセージは見つけるゲームを ON にしたときだけ出せます',
    ]);
  });
});
