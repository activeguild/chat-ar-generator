// 物を押したときの音（docs/specs/ar360-tap-sound.md）。音声ファイルを使わず、波形をその場で計算する

import { SOUND_RATE } from './ambient-sound.js';
import { keepSoundAwake, soundWhenAwake, wakeSound } from './come-back.js';

const TAU = Math.PI * 2;
// 五音音階。どの順に続けて押しても、音がにごらない
const STEPS = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3];
// 鳴り終わる前に同じ物を押したとき、前の音を「プツッ」と言わせずに消す速さ（秒）
const CUT = 0.01;

/** 鳴り始めと終わりを 0 にする。急に始まる・切れると、機械のクリック音が混ざる */
const edges = (t, seconds) => Math.min(1, t * 700) * Math.min(1, (seconds - t) * 30);

/** freq が from から to へ変わる音の、時刻 t での波の位置 */
const sweep = (from, to, fall) => (t) =>
  TAU * (to * t + ((from - to) * (1 - Math.exp(-t * fall))) / fall);

/** 音が from からどんどん高くなる */
const rise = (from, speed) => (t) => (TAU * from * (Math.exp(speed * t) - 1)) / speed;

function pop() {
  const phase = sweep(260, 620, 28);
  return (t) => Math.sin(phase(t)) * Math.exp(-t * 16);
}

function bell() {
  const partials = [
    [1, 1, 3.5],
    [2.76, 0.45, 6],
    [5.4, 0.18, 11],
  ];
  return (t) => {
    let v = 0;
    for (const [ratio, strength, decay] of partials) {
      v += strength * Math.sin(TAU * 1175 * ratio * t) * Math.exp(-t * decay);
    }
    return v;
  };
}

/** 高い音が次々に駆け上がる */
function sparkle() {
  const notes = [1, 1.25, 1.5, 2, 2.5, 3];
  return (t) => {
    let v = 0;
    notes.forEach((ratio, i) => {
      const s = t - i * 0.055;
      if (s > 0) {
        v += Math.sin(TAU * 1319 * ratio * s) * Math.min(1, s * 700) * Math.exp(-s * 9) * 0.92 ** i;
      }
    });
    return v;
  };
}

/** ポチャン。落ちた音の後に、小さなしずくが跳ねる */
function water() {
  const drops = [
    [0, 1, rise(520, 9)],
    [0.13, 0.45, rise(760, 8)],
  ];
  return (t) => {
    let v = 0;
    for (const [at, strength, phase] of drops) {
      const s = t - at;
      if (s > 0) v += strength * Math.sin(phase(s)) * Math.min(1, s * 500) * Math.exp(-s * 20);
    }
    return v;
  };
}

/** ドン。スマホのスピーカーは低い音がほとんど出ないので、皮の張りの音（200 Hz より上）も混ぜる */
function drum() {
  const skin = sweep(170, 88, 22);
  const rim = sweep(420, 236, 30);
  return (t) =>
    Math.sin(skin(t)) * Math.exp(-t * 7) +
    0.55 * Math.sin(rim(t)) * Math.exp(-t * 13) +
    0.25 * Math.sin(TAU * 610 * t) * Math.exp(-t * 45);
}

/** 弦をはじいた音。はじいた形を、少しずつ丸めながらくり返す */
function koto() {
  const period = Math.round(SOUND_RATE / 440);
  // 端の近くをはじいた三角の形。乱数を使うより澄んだ音になる
  const string = Float32Array.from({ length: period }, (_, i) => {
    const p = i / period;
    return p < 0.12 ? p / 0.12 : 1 - (2 * (p - 0.12)) / 0.88;
  });
  let at = 0;
  return () => {
    const next = (at + 1) % period;
    const v = string[at];
    string[at] = (string[at] * 0.62 + string[next] * 0.38) * 0.9965;
    at = next;
    return v;
  };
}

/** ピコン。2 つ目の音が高く伸びる */
function coin() {
  const buzz = (freq, t) =>
    Math.sin(TAU * freq * t) + Math.sin(TAU * freq * 3 * t) / 3 + Math.sin(TAU * freq * 5 * t) / 5;
  return (t) => (t < 0.07 ? buzz(988, t) : buzz(1319, t) * Math.exp(-(t - 0.07) * 7));
}

/** [長さ（秒）, 大きさ, 作り方, 物ごとに高さを変えるか] */
const SOUNDS = new Map([
  ['pop', [0.35, 0.6, pop, true]],
  ['bell', [1.4, 0.45, bell, true]],
  ['sparkle', [0.9, 0.4, sparkle, true]],
  ['water', [0.5, 0.6, water, true]],
  ['drum', [0.8, 0.8, drum, false]],
  ['koto', [1.6, 0.55, koto, true]],
  ['coin', [0.7, 0.35, coin, true]],
]);

/** 1 回分の波形。知らない音なら空 */
export function renderTapSound(sound) {
  const [seconds, peak, make] = SOUNDS.get(sound) ?? [0, 0, () => () => 0];
  const wave = make();
  const samples = Float32Array.from({ length: Math.round(seconds * SOUND_RATE) }, (_, i) => {
    const t = i / SOUND_RATE;
    return wave(t) * edges(t, seconds);
  });
  let max = 0;
  for (const v of samples) max = Math.max(max, Math.abs(v));
  return samples.map((v) => (v * peak) / max);
}

/** index 番目の物の、元の高さに対する倍率 */
export function tapSoundPitch(sound, index) {
  return SOUNDS.get(sound)?.[3] ? STEPS[index % STEPS.length] : 1;
}

/** 押したときの音を作って返す。返した関数は、index 番目の物の音を destination へ鳴らし、鳴り終わる秒数を返す */
export function createTapSound(actx, sound) {
  const samples = renderTapSound(sound);
  const buffer = actx.createBuffer(1, samples.length, SOUND_RATE);
  buffer.copyToChannel(samples, 0);
  const playing = new Map();
  return (destination, index) => {
    const now = actx.currentTime;
    const before = playing.get(index);
    if (before) {
      before.volume.gain.setTargetAtTime(0, now, CUT);
      before.source.stop(now + CUT * 6);
    }
    const source = actx.createBufferSource();
    const volume = actx.createGain();
    source.buffer = buffer;
    source.playbackRate.value = tapSoundPitch(sound, index);
    source.connect(volume);
    volume.connect(destination);
    source.start(now);
    playing.set(index, { source, volume });
    return buffer.duration / source.playbackRate.value;
  };
}

const VOLUME = 0.7;
/** 動画・声が聞こえている間の大きさ。声を止めずに、押した手応えだけ残す */
const VOLUME_UNDER_VOICE = VOLUME / 3;

/**
 * 画像トラッキングの、画面を押したときの音（docs/specs/image-tracking-tap-sound.md）。media は動画・声の要素、
 * isOn() は「音あり」か。ring() で 1 回鳴らし（高さは押すたびに変わる）、update() で音のボタンの切り替えを映す。
 * 音の準備は、押した操作の中でしか始められない端末があるので、最初の ring() で行う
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
          play(output, count % STEPS.length);
          count += 1;
        } catch (err) {
          console.warn(err);
        }
      });
    },
    update,
  };
}
