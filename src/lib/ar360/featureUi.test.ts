import { describe, expect, it } from 'vitest';
import { editConfig, editUploads } from '../../../test/editConfig';
import { editHistory, startHistory } from '../ui/editHistory';
import type { Ar360Config } from './config';
import { draftErrors } from './editing';
import { choosesUnusable, settleUi } from './featureUi';

type Features = Ar360Config['features'];
type Ui = Ar360Config['ui'];

const errorsOf = (config: Ar360Config) => draftErrors(config, editUploads, []);

const on = (config: Ar360Config, features: Partial<Features>, ui: Partial<Ui> = {}) => ({
  ...config,
  features: { ...config.features, ...features },
  ui: { ...config.ui, ...ui },
});
const configOf = (features: Partial<Features>, ui: Partial<Ui>) => on(editConfig, features, ui);

/** 続けて機能を変えた、設定の履歴（古い順。最後がいまの設定） */
const changes = (steps: Ar360Config[], ...patches: Partial<Features>[]): Ar360Config[] =>
  patches.reduce(
    (past, patch) => [...past, settleUi(past, on(past.at(-1) as Ar360Config, patch))],
    steps,
  );
const change = (config: Ar360Config, ...patches: Partial<Features>[]) =>
  changes([config], ...patches).at(-1) as Ar360Config;

describe('settleUi（docs/specs/editor-feature-off.md）', () => {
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
  ])('R2: 音の出る物が%sだけのとき、OFF にすると音のボタンも出さなくする', (_, sounds, off) => {
    const before = configOf(sounds, { sound: 'bottom' });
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

  it('R3: OFF の間に選び直した物は、覚えていた場所に戻さない', () => {
    const start = configOf(
      { findGame: true, fireworks: true },
      { counter: 'top', sound: 'top', reticle: true },
    );
    const past = changes([start], { findGame: false, fireworks: false });
    const chosen = on(past.at(-1) as Ar360Config, {}, { counter: 'bottom', sound: 'bottom' });
    const back = { findGame: true, fireworks: true };
    expect(settleUi([...past, chosen], on(chosen, back)).ui).toMatchObject({
      counter: 'bottom',
      sound: 'bottom',
      reticle: true,
    });
    // 選んでから「出さない」にした
    const removed = on(chosen, {}, { counter: 'none', sound: 'none' });
    expect(settleUi([...past, chosen, removed], on(removed, back)).ui).toMatchObject({
      counter: 'none',
      sound: 'none',
      reticle: true,
    });
    // 照準を ON にしたまま・ON にしてから OFF にした
    const aimed = on(past.at(-1) as Ar360Config, {}, { reticle: true });
    expect(settleUi([...past, aimed], on(aimed, back)).ui.reticle).toBe(true);
    const unaimed = on(aimed, {}, { reticle: false });
    expect(settleUi([...past, aimed, unaimed], on(unaimed, back)).ui.reticle).toBe(false);
  });

  it('R3: 何度か OFF と ON をくり返していても、いちばん新しい場所に戻す', () => {
    const top = configOf({ findGame: true }, { counter: 'top' });
    const past = changes([top], { findGame: false }, { findGame: true });
    const none = on(past.at(-1) as Ar360Config, {}, { counter: 'none' });
    const last = changes([...past, none], { findGame: false }, { findGame: true }).at(-1);
    expect(last?.ui.counter).toBe('none');
  });

  it('R3: 見つけるゲームとクリアの音の両方が戻ると、3 つとも元に戻る', () => {
    const start = configOf(
      { findGame: true, clearSound: 'fanfare' },
      { sound: 'top', counter: 'top', reticle: true },
    );
    const past = changes([start], { findGame: false });
    expect(past.at(-1)?.ui).toEqual(editConfig.ui);
    expect(changes(past, { findGame: true }).at(-1)).toEqual(start);
  });

  it.each([
    [99, 'top'],
    [100, 'none'],
  ])('R3: OFF にした後に %i 回直してから ON に戻すと、見つけた数は %s', (count, expected) => {
    let history = startHistory(configOf({ findGame: true }, { counter: 'top' }), null);
    const edit = (next: (now: Ar360Config) => Ar360Config) => {
      const steps = [...history.past, history.present].map((s) => s.config as Ar360Config);
      const config = settleUi(steps, next(steps.at(-1) as Ar360Config));
      history = editHistory(history, { type: 'change', config, at: 0, separate: true });
    };
    edit((now) => on(now, { findGame: false }));
    for (let i = 0; i < count; i += 1) edit((now) => ({ ...now, title: `${i}` }));
    edit((now) => on(now, { findGame: true }));
    expect((history.present.config as Ar360Config).ui.counter).toBe(expected);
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

describe('choosesUnusable', () => {
  it.each<[string, Partial<Features>, Partial<Ui>, boolean]>([
    ['音が無いのに音のボタンを選んだ', { findGame: true }, { sound: 'top' }, true],
    [
      '見つけるゲームが OFF なのに見つけた数を選んだ',
      { fireworks: true },
      { counter: 'top' },
      true,
    ],
    ['音があって音のボタンを選んだ', { fireworks: true }, { sound: 'top' }, false],
    ['見つけるゲームが ON で見つけた数を選んだ', { findGame: true }, { counter: 'top' }, false],
    ['関わらない物を選んだ', {}, { compass: 'top' }, false],
  ])('%s', (_, features, ui, expected) => {
    const now = configOf(features, {});
    expect(choosesUnusable(now, on(now, {}, ui))).toBe(expected);
  });
});
