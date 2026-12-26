import { type Ar360Config, makesSound } from './config';

type Features = Ar360Config['features'];

/** 機能を OFF にしたときに出さなくした体験中の UI の、元の場所・ON/OFF */
export type HiddenUi = Partial<Pick<Ar360Config['ui'], 'sound' | 'counter' | 'reticle'>>;

/**
 * 360 度の機能を変える（docs/specs/editor-feature-off.md）。機能が無くなって使えなくなる体験中の UI は、
 * 出したままだと確定できないので一緒に出さなくし、元の場所を hidden に入れて返す。
 * 次に機能を戻すときに同じ hidden を渡すと、元の場所に戻す（その間に選び直してある物は変えない）
 */
export function changeFeatures(
  config: Ar360Config,
  patch: Partial<Features>,
  hidden: HiddenUi,
): { config: Ar360Config; hidden: HiddenUi } {
  const before = config.features;
  const features = { ...before, ...patch };
  let { ui } = config;
  let kept = hidden;

  if (makesSound(before) && !makesSound(features)) {
    kept = { ...kept, sound: ui.sound };
    ui = { ...ui, sound: 'none' };
  } else if (!makesSound(before) && makesSound(features)) {
    const { sound = 'none', ...rest } = kept;
    if (ui.sound === 'none') ui = { ...ui, sound };
    kept = rest;
  }

  if (before.findGame && !features.findGame) {
    kept = { ...kept, counter: ui.counter, reticle: ui.reticle };
    ui = { ...ui, counter: 'none', reticle: false };
  } else if (!before.findGame && features.findGame) {
    const { counter = 'none', reticle = false, ...rest } = kept;
    if (ui.counter === 'none') ui = { ...ui, counter };
    ui = { ...ui, reticle: ui.reticle || reticle };
    kept = rest;
  }

  return { config: { ...config, features, ui }, hidden: kept };
}
