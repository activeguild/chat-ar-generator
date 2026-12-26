// 画像トラッキングの、画面を押したときの音（docs/specs/image-tracking-tap-sound.md）。前からある tap-sound.js に足すと、
// 端末に残った前の tap-sound.js と組み合わさったとき、名前が足りずにページ全体が始まらない

import { keepSoundAwake, soundWhenAwake, wakeSound } from './come-back.js';
import { createTapSound } from './tap-sound.js';

/** 高さの段の数（tap-sound.js の tapSoundPitch が、この数でくり返す） */
const STEPS = 5;
const VOLUME = 0.7;
/** 動画・声が聞こえている間の大きさ。声を止めずに、押した手応えだけ残す */
const VOLUME_UNDER_VOICE = VOLUME / 3;

/**
 * media は動画・声の要素、
 * isOn() は「音あり」か。ring() で 1 回鳴らし（高さは押すたびに変わる）、update() で音のボタンの切り替えを映す。
 * 音の準備は、押した操作の中でしか始められない端末があるので、最初の ring() で行う。押すのではなくなぞって鳴らすときは、
 * その前に押した操作の中で prepare() を呼んでおく
 */
export function createPressSound({ sound, media, isOn }) {
  let actx = null;
  let output = null;
  let play = null;
  let asked = false;
  let count = 0;
  function prepare() {
    if (asked) return;
    asked = true;
    try {
      const context = new (window.AudioContext || window.webkitAudioContext)();
      output = context.createGain();
      output.connect(context.destination);
      play = createTapSound(context, sound);
      wakeSound(context);
      keepSoundAwake(context);
      actx = context;
    } catch (err) {
      console.warn(err);
    }
  }
  function update() {
    if (actx === null) return;
    const speaking = media.some((el) => !el.paused && !el.muted);
    output.gain.value = !isOn() ? 0 : speaking ? VOLUME_UNDER_VOICE : VOLUME;
  }
  return {
    ring() {
      if (sound === 'none') return;
      prepare();
      soundWhenAwake(actx, () => {
        // 鳴らせなくても、説明・手に取る動き・タップの演出を止めない
        try {
          update();
          play(output, count % STEPS);
          count += 1;
        } catch (err) {
          console.warn(err);
        }
      });
    },
    update,
    prepare() {
      if (sound !== 'none') prepare();
    },
  };
}
