// 画像トラッキングの環境音（docs/specs/image-tracking-ambient-sound.md）。前からある ambient-sound.js に足さない理由は
// press-sound.js の始めと同じ

import { createSoundGate, playAmbientSound } from './ambient-sound.js';
import { keepSoundAwake, wakeSound } from './come-back.js';

// 360 度の全体の大きさ（ar360.js の master）と同じ
const VOLUME = 0.7;
/** 動画・声が聞こえている間の大きさ */
const VOLUME_UNDER_VOICE = VOLUME / 3;
/** 大きさが変わる速さ（秒）。この 3 倍ほどで変わり終える */
const FADE_IN = 0.5;
const FADE_OUT = 0.3;
const SWITCH = 0.02;

/**
 * 音の入っていない動画だと分かるか。調べる方法はブラウザごとに違い、分からないこともある。
 * トラックの数が分かるなら、それだけで決める（音があっても、復号した量を 0 のまま返すブラウザがあると、声が埋もれる）
 */
const isSilent = (el) =>
  el.audioTracks
    ? el.audioTracks.length === 0
    : el.mozHasAudio === false || el.webkitAudioDecodedByteCount === 0;

const isSpeaking = (el) => !el.paused && !el.muted && !isSilent(el);

/**
 * media は動画・声の要素、isOn() は「音あり」か。start() は、押した操作の中で呼ぶ（端末は、押すまで音を出させない）。
 * update(画像が見えているか) は 1 フレームごと、switched() は音のボタンを切り替えたときに呼ぶ
 */
export function createSceneSound({ sound, media, isOn }) {
  let actx = null;
  let output = null;
  let gate = null;
  let letSleep = null;
  let asked = sound === 'none';
  let level = 0;
  let seen = false;

  function setLevel(next, seconds) {
    if (next === level) return;
    level = next;
    output.gain.setTargetAtTime(next, actx.currentTime, seconds);
  }
  function loudness() {
    if (!seen || !isOn()) return 0;
    return media.some(isSpeaking) ? VOLUME_UNDER_VOICE : VOLUME;
  }

  return {
    start() {
      if (asked) return;
      asked = true;
      try {
        const context = new (window.AudioContext || window.webkitAudioContext)();
        output = context.createGain();
        output.gain.value = 0;
        output.connect(context.destination);
        gate = createSoundGate(context, output);
        wakeSound(context);
        letSleep = keepSoundAwake(context);
        playAmbientSound(context, sound, gate.node);
        actx = context;
      } catch (err) {
        console.warn(err);
      }
    },
    update(visible) {
      seen = visible;
      if (actx === null) return;
      const next = loudness();
      setLevel(next, next > level ? FADE_IN : FADE_OUT);
    },
    switched() {
      if (actx === null) return;
      gate.reopen();
      setLevel(loudness(), SWITCH);
    },
    /** もう鳴らさない */
    stop() {
      asked = true;
      if (actx === null) return;
      gate.stop();
      letSleep();
      actx.close().catch((err) => console.warn(err));
      actx = null;
    },
  };
}
