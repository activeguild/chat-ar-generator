import { type Ar360Config, makesSound } from './config';

type Ui = Ar360Config['ui'];

/**
 * 機能が無くなる前に出していた場所。steps は直してきた設定（古い順）。
 * 無くなってから自分で選び直していれば、前の場所には戻さない（off を返す）
 */
function placeBefore<K extends 'sound' | 'counter' | 'reticle'>(
  steps: Ar360Config[],
  available: (config: Ar360Config) => boolean,
  key: K,
  off: Ui[K],
): Ui[K] {
  for (const step of [...steps].reverse()) {
    if (available(step)) return step.ui[key];
    if (step.ui[key] !== off) return off;
  }
  return off;
}

const hasSound = ({ features }: Ar360Config) => makesSound(features);
const isGame = ({ features }: Ar360Config) => features.findGame;

/**
 * 360 度の機能を変えた後の体験中の UI をそろえる（docs/specs/editor-feature-off.md）。
 * 機能が無くなって使えなくなる物は、出したままだと確定できないので一緒に出さなくし、
 * 機能を戻したら元の場所に戻す。元の場所は、取り消しの履歴（steps。最後がいまの設定）から探す。
 * 別に覚えると、「元に戻す」と食い違う。履歴の上限（100 回分）より前に OFF にした物は戻さない
 */
export function settleUi(steps: Ar360Config[], next: Ar360Config): Ar360Config {
  const now = steps[steps.length - 1] as Ar360Config;
  const ui = { ...next.ui };
  if (hasSound(now) && !hasSound(next)) ui.sound = 'none';
  if (!hasSound(now) && hasSound(next) && ui.sound === 'none') {
    ui.sound = placeBefore(steps, hasSound, 'sound', 'none');
  }
  if (isGame(now) && !isGame(next)) {
    ui.counter = 'none';
    ui.reticle = false;
  }
  if (!isGame(now) && isGame(next)) {
    if (ui.counter === 'none') ui.counter = placeBefore(steps, isGame, 'counter', 'none');
    if (!ui.reticle) ui.reticle = placeBefore(steps, isGame, 'reticle', false);
  }
  return { ...next, ui };
}

/**
 * 機能が無いのに、音のボタン・見つけた数を選び直したか。取り消しの 1 回分に必ず残す
 * （すぐに選び直した分とまとめて消えると、settleUi が選び直したことに気づけない）。
 * 照準は ON/OFF なので、もともとまとまらない
 */
export function choosesUnusable(now: Ar360Config, next: Ar360Config): boolean {
  return (
    (!hasSound(now) && now.ui.sound !== next.ui.sound) ||
    (!isGame(now) && now.ui.counter !== next.ui.counter)
  );
}
