// 見つけるゲームで全部見つけたときの音（docs/specs/find-game-clear-sound.md）。音声ファイルを使わず、波形をその場で計算する

import { SOUND_RATE } from './ambient-sound.js';
import { renderTapSound } from './tap-sound.js';

const TAU = Math.PI * 2;
/** いちばん大きいところの大きさ */
const PEAK = 0.6;
/** 途中で止めるとき、「プツッ」と言わせずに消す速さ（秒） */
const CUT = 0.03;

// 音の高さ（Hz）
const G4 = 392;
const C5 = 523.25;
const E5 = 659.25;
const G5 = 783.99;
const C6 = 1046.5;

/** ラッパの音。吹き始めは丸く、すぐに明るくなる。hold は吹いている長さ（秒） */
const brass = (freq, hold) => (t) => {
  if (t > hold + 0.5) return 0;
  const blow = Math.min(1, t * 45) * Math.min(1, Math.exp((hold - t) * 14));
  const bright = 0.55 + 0.17 * Math.min(1, t * 12);
  // 倍音ごとに sin を呼ぶと、開始ボタンを押したときにスマホが止まって見えるほど重いので、前の 2 つから求める
  const turn = 2 * Math.cos(TAU * freq * t);
  let before = 0;
  let wave = Math.sin(TAU * freq * t);
  let strength = 1;
  let v = 0;
  for (let h = 1; h <= 8; h++) {
    v += strength * wave;
    strength *= bright;
    const next = turn * wave - before;
    before = wave;
    wave = next;
  }
  return v * blow;
};

/** 録った音を、高さを変えて鳴らす */
function sample(sound, pitch) {
  const samples = renderTapSound(sound);
  return (t) => {
    const at = t * SOUND_RATE * pitch;
    const i = Math.floor(at);
    if (i + 1 >= samples.length) return 0;
    return samples[i] + (samples[i + 1] - samples[i]) * (at - i);
  };
}

/** 太鼓のふちを打つ「カッ」 */
const rim = (t) =>
  (Math.sin(TAU * 1250 * t) + 0.6 * Math.sin(TAU * 2030 * t)) * Math.exp(-t * 60) * 0.35;

/** 軽く 3 つ駆け上がって、和音で長く伸ばす */
function fanfare() {
  const notes = [
    [0, 1, brass(G4, 0.1)],
    [0.14, 1, brass(C5, 0.1)],
    [0.28, 1, brass(E5, 0.1)],
    [0.42, 1.1, brass(G5, 0.24)],
    [0.74, 0.9, brass(E5, 0.1)],
  ];
  for (const [freq, strength] of [
    [C5 / 2, 0.6],
    [C5, 0.6],
    [E5, 0.6],
    [G5, 0.8],
    [C6, 0.6],
  ]) {
    notes.push([0.88, strength, brass(freq, 1.1)]);
  }
  return notes;
}

/** 鐘が順に上がって、最後に重なる */
function chime() {
  return [
    [0, 0.8, sample('bell', 0.5)],
    [0.16, 0.8, sample('bell', 0.625)],
    [0.32, 0.8, sample('bell', 0.75)],
    [0.48, 1, sample('bell', 1)],
    [0.8, 0.7, sample('bell', 0.5)],
    [0.8, 0.7, sample('bell', 0.75)],
    [0.8, 1, sample('bell', 1.25)],
    [0.95, 0.4, sample('sparkle', 1)],
  ];
}

/** ドン・ドン・カカッ・ドン、だんだん速い連打から、大きな一打 */
function taiko() {
  const don = sample('drum', 1);
  const rolls = [1.1, 1.24, 1.36, 1.46, 1.54, 1.61];
  return [
    [0, 0.9, don],
    [0.3, 0.9, don],
    [0.55, 1, rim],
    [0.67, 1, rim],
    [0.8, 0.9, don],
    ...rolls.map((at, i) => [at, 0.4 + i * 0.07, don]),
    [1.75, 1.3, don],
    [1.75, 0.8, sample('drum', 0.7)],
    [1.75, 1, rim],
  ];
}

/** [長さ（秒）, 作り方]。作り方は [始まる時刻, 強さ, 波形] の並びを返す */
const SOUNDS = new Map([
  ['fanfare', [2.4, fanfare]],
  ['chime', [2.8, chime]],
  ['taiko', [2.9, taiko]],
]);

/** 1 回分の波形。知らない音なら空 */
export function renderClearSound(sound) {
  const [seconds, make] = SOUNDS.get(sound) ?? [0, () => []];
  const samples = new Float32Array(Math.round(seconds * SOUND_RATE));
  for (const [at, strength, wave] of make()) {
    for (let i = Math.round(at * SOUND_RATE); i < samples.length; i++) {
      samples[i] += strength * wave(i / SOUND_RATE - at);
    }
  }
  let max = 0;
  for (const v of samples) max = Math.max(max, Math.abs(v));
  return samples.map((v, i) => {
    const left = (samples.length - 1 - i) / SOUND_RATE;
    return ((v * PEAK) / max) * Math.min(1, left * 5);
  });
}

/**
 * クリアの音を作って返す。play(destination, wait) は wait 秒おいて 1 回鳴らし、鳴り終わるまでの秒数を返す。
 * stop() は、鳴っている音を止める
 */
export function createClearSound(actx, sound) {
  const samples = renderClearSound(sound);
  const buffer = actx.createBuffer(1, samples.length, SOUND_RATE);
  buffer.copyToChannel(samples, 0);
  let playing = null;
  function stop() {
    if (playing === null) return;
    const now = actx.currentTime;
    playing.volume.gain.setTargetAtTime(0, now, CUT);
    playing.source.stop(now + CUT * 6);
    playing = null;
  }
  return {
    play(destination, wait = 0) {
      stop();
      const source = actx.createBufferSource();
      const volume = actx.createGain();
      source.buffer = buffer;
      source.connect(volume);
      volume.connect(destination);
      source.start(actx.currentTime + wait);
      playing = { source, volume };
      return wait + buffer.duration;
    },
    stop,
  };
}
