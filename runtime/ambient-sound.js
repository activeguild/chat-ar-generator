// 360 度の環境音（docs/specs/ar360-ambient-sound.md）。音声ファイルを使わず、波形をその場で計算してくり返す。
// 長さの違う層を重ねるので、同じくり返しには聞こえにくい

// 高い音まで要らないので、計算と使うメモリーを減らすために低くする（鳴らすときにブラウザが端末の値に直す）
export const SOUND_RATE = 22050;
// くり返しの終わりを始まりに重ねて、継ぎ目を消す長さ（秒）
const SEAM = 1;
const FADE_IN = 2;
// チャット画面が編集画面を開くときに、プレビューのページへ送る知らせ（src/components/PreviewPanel/PreviewPanel.tsx）
const QUIET_MESSAGE = 'ar-quiet';

const TAU = Math.PI * 2;

/** 毎回同じ音になる乱数。開くたびに、耳ざわりな並びが偶然できないようにする */
function randomFrom(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 高い音を削る。freq は呼ぶたびに変えてよい */
function lowpass() {
  let y = 0;
  return (x, freq) => {
    const w = (TAU * freq) / SOUND_RATE;
    y += (w / (1 + w)) * (x - y);
    return y;
  };
}

/** freq のまわりだけを通す。風のうなりに使う */
function resonance(damping) {
  let low = 0;
  let band = 0;
  return (x, freq) => {
    const f = 2 * Math.sin((Math.PI * freq) / SOUND_RATE);
    low += f * band;
    band += f * (x - low - damping * band);
    return band;
  };
}

/** 大きさをそろえる。左右のつり合いは変えない */
function level(channels, peak) {
  let max = 0;
  for (const samples of channels) for (const v of samples) max = Math.max(max, Math.abs(v));
  for (const samples of channels) for (let i = 0; i < samples.length; i++) samples[i] *= peak / max;
  return channels;
}

/**
 * 鳴り続ける音の層。makeVoice(noise, channel) が返す関数を、くり返しの中の位置（0〜1）で呼ぶ。
 * 位置で決まる大きさは、0 と 1 で同じになるように作る
 */
function bed(seconds, peak, seed, makeVoice) {
  const length = seconds * SOUND_RATE;
  const seam = SEAM * SOUND_RATE;
  const channels = [0, 1].map((channel) => {
    const random = randomFrom(seed + channel);
    const voice = makeVoice(() => random() * 2 - 1, channel);
    const samples = new Float32Array(length);
    for (let i = 0; i < length + seam; i++) {
      const v = voice((i % length) / length);
      if (i < seam) samples[i] = v * Math.sin((i / seam) * (Math.PI / 2));
      else if (i < length) samples[i] = v;
      else samples[i - length] += v * Math.cos(((i - length) / seam) * (Math.PI / 2));
    }
    return samples;
  });
  return level(channels, peak);
}

/** 鳴き声・しずくなど、短い音を並べる層。はみ出した音は始まりに回り込む */
function events(seconds, peak, seed, compose) {
  const length = seconds * SOUND_RATE;
  const channels = [new Float32Array(length), new Float32Array(length)];
  /** at 秒から duration 秒。pan は 0（左）〜1（右）、tone(t, p) は t 秒・進み p（0〜1）の波形 */
  const add = (at, duration, pan, tone) => {
    const start = Math.floor(at * SOUND_RATE);
    const count = Math.floor(duration * SOUND_RATE);
    const left = Math.cos((pan * Math.PI) / 2);
    const right = Math.sin((pan * Math.PI) / 2);
    for (let i = 0; i < count; i++) {
      const v = tone(i / SOUND_RATE, i / count);
      const to = (start + i) % length;
      channels[0][to] += v * left;
      channels[1][to] += v * right;
    }
  };
  compose(add, randomFrom(seed), seconds);
  return level(channels, peak);
}

/** 寄せて（ゆっくり大きく）返す（小さくなって消える） */
function swell(p) {
  const phase = ((p % 1) + 1) % 1;
  return phase < 0.35 ? (phase / 0.35) ** 2.5 : ((1 - phase) / 0.65) ** 2;
}

function surf(count) {
  return (noise, channel) => {
    const deep = lowpass();
    const top = lowpass();
    const cut = lowpass();
    return (p) => {
      const s = swell(p * count - channel * 0.04);
      const x = noise();
      const hiss = top(x, 700 + 4500 * s);
      return deep(x, 220) * (0.5 + s) + (hiss - cut(hiss, 350)) * s;
    };
  };
}

/** くり返しの中で、不規則に強くなったり弱くなったりする（0〜1） */
const gust = (p) =>
  0.5 +
  0.25 * Math.sin(TAU * 2 * p) +
  0.15 * Math.sin(TAU * 3 * p + 1) +
  0.1 * Math.sin(TAU * 7 * p + 2);

function blow(lowest, range, damping) {
  return (noise, channel) => {
    const body = resonance(damping);
    const soft = lowpass();
    return (p) => {
      const g = gust(p - channel * 0.01);
      return soft(body(noise(), lowest + range * g), 1800) * (0.2 + 0.8 * g);
    };
  };
}

/** 遠くの空気の音。鳴き声だけだと、間が無音になって不自然に聞こえる */
function air(freq) {
  return (noise, channel) => {
    const soft = lowpass();
    const softer = lowpass();
    return (p) => softer(soft(noise(), freq), freq) * (0.6 + 0.4 * gust(p - channel * 0.02));
  };
}

const bell = (p) => Math.sin(Math.PI * p) ** 2;

/** 高さが from から to へ動く音 */
const glide = (from, to, seconds) => (t) =>
  Math.sin(TAU * (from * t + ((to - from) * t * t) / (2 * seconds)));

function raindrops(add, random, seconds) {
  for (let i = 0; i < seconds * 28; i++) {
    const freq = 1100 + random() * 3200;
    const loud = random() ** 3;
    const decay = 250 + random() * 500;
    add(
      random() * seconds,
      0.03,
      random(),
      (t) => loud * Math.sin(TAU * freq * t) * Math.exp(-t * decay),
    );
  }
}

function birdsong(add, random, seconds) {
  const calls = 9;
  for (let i = 0; i < calls; i++) {
    const at = ((i + random() * 0.6) * seconds) / calls;
    const pan = 0.1 + random() * 0.8;
    const loud = 0.35 + random() * 0.65;
    const pitch = 0.9 + random() * 0.25;
    if (i % 3 === 0) {
      // チチチチ
      const count = 4 + Math.floor(random() * 3);
      const note = glide(4900 * pitch, 3500 * pitch, 0.07);
      for (let k = 0; k < count; k++) {
        add(at + k * 0.13, 0.07, pan, (t, p) => loud * 0.8 * note(t) * bell(p));
      }
    } else if (i % 3 === 1) {
      // ピーヒョロ（震えながら下がる）
      const note = glide(3300 * pitch, 2500 * pitch, 0.55);
      add(at, 0.18, pan, (t, p) => loud * Math.sin(TAU * 3000 * pitch * t) * bell(p));
      add(
        at + 0.22,
        0.55,
        pan,
        (t, p) => loud * note(t + 0.0022 * Math.sin(TAU * 17 * t)) * bell(p),
      );
    } else {
      // ホーホケ（長い音の後に、短く跳ね上がる）
      const up = glide(2300 * pitch, 3900 * pitch, 0.11);
      const down = glide(3700 * pitch, 2700 * pitch, 0.16);
      add(at, 0.6, pan, (t, p) => loud * 0.7 * Math.sin(TAU * 1900 * pitch * t) * bell(p));
      add(at + 0.64, 0.11, pan, (t, p) => loud * up(t) * bell(p));
      add(at + 0.76, 0.16, pan, (t, p) => loud * down(t) * bell(p));
    }
  }
}

/** 鈴虫（リーンリーン） */
function bellCrickets(add, random, seconds) {
  const songs = 3;
  for (let i = 0; i < songs; i++) {
    const at = (i * seconds) / songs + random();
    const pan = [0.2, 0.75, 0.45][i];
    const pitch = 4000 + random() * 250;
    for (let k = 0; k < 4; k++) {
      add(at + k * 1.05, 1, pan, (t, p) => {
        const shake = 0.55 + 0.45 * Math.sin(TAU * 34 * t);
        const tone = Math.sin(TAU * pitch * t) + 0.5 * Math.sin(TAU * (pitch + 60) * t);
        return tone * shake * bell(p ** 0.7);
      });
    }
  }
}

/** こおろぎ（コロコロコロ） */
function crickets(add, random, seconds) {
  const songs = 5;
  for (let i = 0; i < songs; i++) {
    const at = (i * seconds) / songs + random() * 0.8;
    const pan = i % 2 === 0 ? 0.85 : 0.1;
    const pitch = 3100 + (i % 2) * 280;
    const loud = 0.5 + random() * 0.5;
    for (let k = 0; k < 14; k++) {
      add(at + k * 0.075, 0.045, pan, (t, p) => loud * Math.sin(TAU * pitch * t) * bell(p));
    }
  }
}

function rumble(noise, channel) {
  const deep = lowpass();
  const deeper = lowpass();
  return (p) => deeper(deep(noise(), 420), 420) * (0.55 + 0.45 * gust(p - channel * 0.03));
}

function bubbles(add, random, seconds) {
  const groups = 6;
  for (let i = 0; i < groups; i++) {
    let at = ((i + random() * 0.7) * seconds) / groups;
    const pan = 0.15 + random() * 0.7;
    const count = 4 + Math.floor(random() * 7);
    for (let k = 0; k < count; k++) {
      const duration = 0.05 + random() * 0.07;
      const from = 320 + random() * 500;
      const note = glide(from, from * 1.7, duration);
      const loud = 0.3 + random() * 0.7;
      add(
        at,
        duration,
        pan + (random() - 0.5) * 0.2,
        (t, p) => loud * note(t) * Math.sin(Math.PI * Math.sqrt(p)) * (1 - p),
      );
      at += 0.05 + random() * 0.13;
    }
  }
}

function shower(noise) {
  const top = lowpass();
  const cut = lowpass();
  const roof = lowpass();
  return () => {
    const x = noise();
    const hiss = top(x, 7000);
    return hiss - cut(hiss, 900) + roof(x, 400) * 0.8;
  };
}

// 層の大きさの合計は、物の場所を知らせる立体音響の音（ar360.js の chime の 0.45）を超えない。
// スマホのスピーカーは低い音がほとんど出ないので、風と水の中も 300 Hz より上を含める
const SOUNDS = new Map([
  ['waves', [() => bed(13, 0.24, 1, surf(2)), () => bed(17, 0.12, 11, surf(2))]],
  ['rain', [() => bed(7, 0.17, 21, shower), () => events(11, 0.13, 31, raindrops)]],
  [
    'wind',
    [() => bed(17, 0.26, 41, blow(260, 440, 0.7)), () => bed(11, 0.07, 51, blow(700, 500, 0.25))],
  ],
  ['birds', [() => bed(11, 0.06, 61, air(900)), () => events(23, 0.2, 71, birdsong)]],
  [
    'insects',
    [
      () => bed(11, 0.05, 81, air(500)),
      () => events(17, 0.1, 91, bellCrickets),
      () => events(13, 0.07, 101, crickets),
    ],
  ],
  ['underwater', [() => bed(17, 0.26, 111, rumble), () => events(13, 0.12, 121, bubbles)]],
]);

/** 種類ごとの波形。層ごとに [左, 右] */
export function renderAmbientSound(sound) {
  return (SOUNDS.get(sound) ?? []).map((render) => render());
}

/** 環境音を destination へ流し始める */
export function playAmbientSound(actx, sound, destination) {
  const layers = SOUNDS.get(sound);
  if (!layers) return;
  const play = (render) => {
    try {
      const channels = render();
      const buffer = actx.createBuffer(2, channels[0].length, SOUND_RATE);
      channels.forEach((samples, i) => {
        buffer.copyToChannel(samples, i);
      });
      const source = actx.createBufferSource();
      const volume = actx.createGain();
      source.buffer = buffer;
      source.loop = true;
      volume.gain.setValueAtTime(0, actx.currentTime);
      volume.gain.linearRampToValueAtTime(1, actx.currentTime + FADE_IN);
      source.connect(volume);
      volume.connect(destination);
      source.start();
    } catch (err) {
      console.warn(err);
    }
  };
  // 波形の計算はスマホで 1 層 0.1 秒ほどかかる。開始ボタンの処理と描画を続けて止めないよう、1 層ずつ間を空ける
  layers.forEach((render, i) => {
    setTimeout(() => play(render), i * 200);
  });
}

/**
 * 環境音だけの音量の口を作って返す。ページが隠れている間と、チャット画面が編集画面を開いたときは音を止める
 * （描画と違い、鳴り続ける音は、隠れても別の画面が重なっても自動では止まらない）。
 * AudioContext ごと止めると時計も止まり、その間に予約した花火などの音が、戻った瞬間にまとめて鳴る。
 * reopen は、止めた音を流し直す（音のボタンをキーで押したときは pointerup が来ない）。stop を呼ぶと、見るのをやめる
 */
export function createSoundGate(actx, destination) {
  const gate = actx.createGain();
  gate.connect(destination);
  let quiet = false;
  const update = () => {
    gate.gain.value = quiet || document.hidden ? 0 : 1;
  };
  // iOS は、電話や別のアプリで止めた音を、画面を押すまで戻させないことがある
  const wake = () => {
    if (actx.state !== 'running') actx.resume().catch((err) => console.warn(err));
  };
  const onVisibility = () => {
    update();
    if (!document.hidden) wake();
  };
  const onMessage = (event) => {
    if (event.origin !== window.location.origin || event.data?.type !== QUIET_MESSAGE) return;
    quiet = true;
    update();
  };
  const reopen = () => {
    quiet = false;
    update();
    wake();
  };
  update();
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('message', onMessage);
  window.addEventListener('pointerup', reopen);
  const stop = () => {
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('message', onMessage);
    window.removeEventListener('pointerup', reopen);
  };
  return { node: gate, reopen, stop };
}
