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

/** 流れる水。いくつもの高さの水音が、別々に強くなったり弱くなったりする */
function flow(noise, channel) {
  const low = resonance(0.9);
  const high = resonance(0.8);
  const soft = lowpass();
  return (p) => {
    const x = noise();
    const a = gust(p * 3 - channel * 0.05);
    const b = gust(p * 5 + 0.3 + channel * 0.05);
    return soft(low(x, 480 + 160 * a) * (0.8 + 0.4 * a) + high(x, 1300 + 500 * b) * 0.5 * b, 3200);
  };
}

/** 石の間で水が跳ねる、コポコポという音 */
function gurgles(add, random, seconds) {
  for (let i = 0; i < seconds * 16; i++) {
    const duration = 0.03 + random() * 0.06;
    const from = 450 + random() * 900;
    const note = glide(from, from * (1.15 + random() * 0.5), duration);
    const loud = 0.15 + random() ** 2 * 0.85;
    add(
      random() * seconds,
      duration,
      random(),
      (t, p) => loud * note(t) * Math.sin(Math.PI * Math.sqrt(p)) * (1 - p),
    );
  }
}

/** 炎のゆらぎ（ゴーという低い音） */
function flame(noise, channel) {
  const body = resonance(1.1);
  const soft = lowpass();
  return (p) => {
    const g = gust(p * 4 - channel * 0.03);
    return soft(body(noise(), 260 + 180 * g), 900) * (0.45 + 0.55 * g);
  };
}

/** 薪のはぜる音（パチパチ）。続けて鳴ったり、少し間が空いたりする */
function crackles(add, random, seconds) {
  const groups = 14;
  for (let i = 0; i < groups; i++) {
    let at = ((i + random() * 0.7) * seconds) / groups;
    const pan = 0.25 + random() * 0.5;
    const count = 3 + Math.floor(random() * 9);
    for (let k = 0; k < count; k++) {
      const loud = 0.12 + random() ** 3 * 0.88;
      const decay = 180 + random() * 400;
      const snap = 1200 + random() * 2600;
      add(at, 0.03, pan + (random() - 0.5) * 0.3, (t) => {
        const crack = 0.6 * (random() * 2 - 1) + 0.6 * Math.sin(TAU * snap * t);
        // 1 ミリ秒で立ち上げる。0 から急に始めると、機械のクリック音に聞こえる
        return loud * crack * Math.min(1, t * 1000) * Math.exp(-t * decay);
      });
      at += 0.02 + random() ** 2 * 0.22;
    }
  }
}

/** 遠くの木々のセミ（ジー） */
function cicadaChorus(noise, channel) {
  const shrill = resonance(0.12);
  const edge = resonance(0.3);
  let n = 0;
  return (p) => {
    n++;
    const buzz = 0.6 + 0.4 * Math.sin((TAU * (92 + channel * 5) * n) / SOUND_RATE);
    const g = gust(p * 2 - channel * 0.1);
    return edge(shrill(noise(), 4300 + channel * 200), 4300) * buzz * (0.55 + 0.45 * g);
  };
}

/** ミンミンゼミ（ミーンミンミンミンミー） */
function cicadaSong(add, random, seconds) {
  const songs = 2;
  for (let i = 0; i < songs; i++) {
    const pan = [0.25, 0.7][i];
    const loud = [1, 0.6][i];
    const pitch = 3700 + random() * 300;
    let at = (i * seconds) / songs + random();
    const mee = (duration, strength, fall) => {
      add(at, duration, pan, (t, p) => {
        // 羽の震え。この速さが「ミ」の声の高さに聞こえる
        const beat = 0.5 + 0.5 * Math.sin(TAU * (430 * t - (fall * t * t) / (2 * duration)));
        const tone = Math.sin(TAU * pitch * t) + 0.5 * Math.sin(TAU * pitch * 1.23 * t + 1);
        return loud * strength * tone * beat * bell(p ** 0.55);
      });
      at += duration;
    };
    mee(0.9, 0.7, 0);
    for (let k = 0; k < 6; k++) mee(0.42, 0.85 + 0.03 * k, 20);
    mee(1.7, 0.8, 130);
  }
}

/** 風鈴（チリーン）。風が吹くと 2〜4 回続けて鳴り、余韻を引く */
function windchimes(add, random, seconds) {
  const gusts = 4;
  const partials = [
    [1, 1, 1.6],
    [2.32, 0.35, 2.8],
    [3.85, 0.12, 5],
  ];
  for (let i = 0; i < gusts; i++) {
    let at = ((i + random() * 0.5) * seconds) / gusts;
    const pan = 0.3 + random() * 0.4;
    const count = 2 + Math.floor(random() * 3);
    for (let k = 0; k < count; k++) {
      const freq = 2350 * (1 + (random() - 0.5) * 0.004);
      const loud = (0.45 + random() * 0.55) * 0.8 ** k;
      add(at, 2.8, pan, (t, p) => {
        let v = 0;
        for (const [ratio, strength, decay] of partials) {
          v += strength * Math.sin(TAU * freq * ratio * t) * Math.exp(-t * decay);
        }
        // 舌（ぜつ）が当たるので、少しうなる。最後は 0 まで下げて、切れ目を作らない
        return loud * v * (1 + 0.12 * Math.sin(TAU * 5 * t)) * Math.min(1, t * 500) * (1 - p);
      });
      at += 0.22 + random() * 0.5;
    }
  }
}

/** 半音の番号（69 = 440 Hz のラ）の周波数 */
const pitch = (note) => 440 * 2 ** ((note - 69) / 12);

/** たたいた音・はじいた音を作る。曲では同じ高さを何度も鳴らすので、波形は高さごとに 1 回だけ計算する */
function struck(seconds, partials) {
  const made = new Map();
  return (note) => {
    if (!made.has(note)) {
      const length = Math.floor(seconds * SOUND_RATE);
      const wave = new Float32Array(length);
      for (const [ratio, strength, decay] of partials) {
        const step = (TAU * pitch(note) * ratio) / SOUND_RATE;
        for (let i = 0; i < length; i++) {
          const t = i / SOUND_RATE;
          // 最後は 0 まで下げて、切れ目を作らない
          wave[i] +=
            strength *
            Math.sin(step * i) *
            Math.exp(-t * decay) *
            Math.min(1, t * 700) *
            (1 - i / length);
        }
      }
      made.set(note, wave);
    }
    const wave = made.get(note);
    return (t) => wave[Math.min(wave.length - 1, Math.round(t * SOUND_RATE))];
  };
}

// この製品のために作った曲（docs/specs/ambient-music.md）。[小節の中の拍, 半音の番号] を小節ごとに並べる。
// 曲の長さは拍の間隔の整数倍にする（くり返しの継ぎ目で拍がずれないように）
const MUSICBOX_CHORDS = [
  [65, 69, 72],
  [62, 65, 69],
  [58, 62, 65],
  [60, 64, 67],
  [65, 69, 72],
  [62, 65, 69],
  [67, 70, 74],
  [60, 64, 67],
  [58, 62, 65],
  [60, 64, 67],
  [69, 72, 76],
  [62, 65, 69],
  [58, 62, 65],
  [60, 64, 67],
  [65, 69, 72],
  [65, 69, 72],
];
const MUSICBOX_TUNE = [
  [
    [0, 81],
    [2, 84],
  ],
  [
    [0, 86],
    [2, 81],
  ],
  [
    [0, 82],
    [1, 86],
    [2, 89],
  ],
  [
    [0, 88],
    [2, 84],
  ],
  [
    [0, 81],
    [2, 84],
  ],
  [
    [0, 89],
    [2, 86],
  ],
  [
    [0, 82],
    [1, 81],
    [2, 79],
  ],
  [[0, 84]],
  [
    [0, 86],
    [2, 89],
  ],
  [
    [0, 88],
    [2, 91],
  ],
  [
    [0, 93],
    [2, 88],
  ],
  [[0, 89]],
  [
    [0, 86],
    [1, 89],
    [2, 86],
  ],
  [
    [0, 84],
    [1, 82],
    [2, 79],
  ],
  [
    [0, 81],
    [2, 79],
  ],
  [[0, 77]],
];

/** オルゴール。3 拍子で、和音を 1 音ずつ分けて鳴らす上に、ふしを重ねる */
function musicbox(add, random, seconds) {
  const beat = seconds / 48;
  const comb = struck(1.8, [
    [1, 1, 2],
    [2, 0.22, 3.5],
    [5.4, 0.1, 16],
  ]);
  const play = (at, note, loud, pan) => {
    const wave = comb(note);
    // 櫛の歯がはじかれる時機は、わずかにそろわない
    add(at + random() * 0.012, 1.8, pan, (t) => loud * wave(t));
  };
  MUSICBOX_CHORDS.forEach((chord, bar) => {
    chord.forEach((note, i) => {
      play((bar * 3 + i) * beat, note, i === 0 ? 0.42 : 0.3, 0.38);
    });
    for (const [at, note] of MUSICBOX_TUNE[bar]) play((bar * 3 + at) * beat, note, 0.8, 0.58);
  });
}

// 1 文字が 0.125 秒。D: ドン / d: 軽いドン / k: 縁のカッ / C: 鉦の強い音 / c: 鉦の軽い音
const MATSURI = [
  ['D...d...D.d.D...', '..k...k.....k.k.', 'C.ccC.ccC.ccC.cc'],
  ['D...d...D.d.D...', '..k...k.....k.kk', 'C.ccC.ccC.ccC.cc'],
  ['D..d..D...d.D...', '....k...k.....k.', 'C.ccC.ccC.ccC.cc'],
  ['D.d.D.d.D.D.....', '............k.kk', 'C.ccC.ccC.c.C...'],
];

/** ドン。スマホのスピーカーは低い音がほとんど出ないので、皮の張りの音（200 Hz より上）も混ぜる */
function bigDrum(t) {
  const fall = (from, to, speed) =>
    TAU * (to * t + ((from - to) * (1 - Math.exp(-t * speed))) / speed);
  return (
    Math.sin(fall(165, 92, 22)) * Math.exp(-t * 7.5) +
    0.5 * Math.sin(fall(400, 235, 30)) * Math.exp(-t * 14) +
    0.2 * Math.sin(TAU * 610 * t) * Math.exp(-t * 45)
  );
}

/** お祭りの太鼓。太鼓と、縁を打つ音と、鉦（かね） */
function matsuri(add, random, seconds) {
  const step = seconds / 128;
  const soften = (t, p) => Math.min(1, t * 700) * (1 - p);
  const hits = {
    D: [0.55, 0.45, (t, p) => bigDrum(t) * soften(t, p)],
    d: [0.45, 0.5, (t, p) => 0.5 * bigDrum(t * 1.12) * soften(t, p)],
    k: [
      0.07,
      0.66,
      (t, p) =>
        0.4 * (Math.sin(TAU * 980 * t) + 0.6 * Math.sin(TAU * 1730 * t)) * soften(t, p) * (1 - p),
    ],
    C: [0.3, 0.28, (t, p) => 0.16 * gong(t, 9) * soften(t, p)],
    c: [0.09, 0.28, (t, p) => 0.1 * gong(t, 40) * soften(t, p)],
  };
  for (let bar = 0; bar < 8; bar++) {
    for (const line of MATSURI[bar % 4]) {
      [...line].forEach((mark, i) => {
        if (mark === '.') return;
        const [duration, pan, tone] = hits[mark];
        // 人が打つように、強さを少しずつ変える
        const loud = 0.85 + random() * 0.15;
        add((bar * 16 + i) * step, duration, pan, (t, p) => loud * tone(t, p));
      });
    }
  }
}

/** 鉦の、にごった金属の音 */
const gong = (t, decay) =>
  (Math.sin(TAU * 2140 * t) + 0.8 * Math.sin(TAU * 3370 * t) + 0.5 * Math.sin(TAU * 4710 * t)) *
  Math.exp(-t * decay);

const SLEIGH_TUNE = [
  [
    [0, 79],
    [1, 83],
    [2, 86],
    [3, 83],
  ],
  [
    [0, 84],
    [2, 88],
  ],
  [
    [0, 86],
    [1, 84],
    [2, 81],
    [3, 84],
  ],
  [[0, 83]],
  [
    [0, 83],
    [1, 79],
    [2, 83],
    [3, 88],
  ],
  [
    [0, 88],
    [1, 86],
    [2, 84],
  ],
  [
    [0, 81],
    [1, 84],
    [2, 83],
    [3, 81],
  ],
  [[0, 86]],
  [
    [0, 86],
    [1, 83],
    [2, 79],
    [3, 83],
  ],
  [
    [0, 84],
    [1, 88],
    [2, 86],
    [3, 84],
  ],
  [
    [0, 81],
    [1, 86],
    [2, 84],
    [3, 81],
  ],
  [[0, 79]],
];
// 小節ごとの、下で支える 2 つの音（1 拍目と 3 拍目）
const SLEIGH_BASS = [
  [67, 74],
  [60, 67],
  [62, 69],
  [67, 74],
  [64, 71],
  [60, 67],
  [69, 76],
  [62, 69],
  [67, 74],
  [60, 67],
  [62, 69],
  [67, 74],
];

/** 冬の鈴。シャンシャンと振り続ける鈴の上で、鉄琴が弾むふしを鳴らす */
function sleigh(add, random, seconds) {
  const beat = seconds / 48;
  const plate = struck(1.6, [
    [1, 1, 3.2],
    [2.76, 0.25, 9],
    [5.4, 0.08, 18],
  ]);
  const play = (at, note, loud, pan) => {
    const wave = plate(note);
    add(at, 1.6, pan, (t) => loud * wave(t));
  };
  SLEIGH_TUNE.forEach((bar, i) => {
    for (const [at, note] of bar) play((i * 4 + at) * beat, note, 0.7, 0.56);
    SLEIGH_BASS[i].forEach((note, k) => {
      play((i * 4 + k * 2) * beat, note, 0.35, 0.42);
    });
  });
  // たくさんの小さな鈴が、ばらばらに揺れて鳴る。1 振りごとに計算すると重いので、4 通りを順に使う
  const jingles = [4650, 5480, 6310, 7240, 8150, 9120];
  const shakes = Array.from({ length: 4 }, () => {
    const phases = jingles.map(() => random() * TAU);
    return Float32Array.from({ length: Math.floor(0.16 * SOUND_RATE) }, (_, i) => {
      const t = i / SOUND_RATE;
      let v = 0;
      jingles.forEach((freq, k) => {
        v += Math.sin(TAU * freq * t + phases[k]);
      });
      return v * Math.exp(-t * 26) * Math.min(1, t * 250) * (1 - t / 0.16);
    });
  });
  for (let i = 0; i < 96; i++) {
    const loud = i % 2 === 0 ? 0.11 : 0.065;
    const shake = shakes[(i * 3) % 4];
    add((i * beat) / 2, 0.16, 0.5, (t) => loud * shake[Math.round(t * SOUND_RATE)]);
  }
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
  ['stream', [() => bed(13, 0.24, 131, flow), () => events(17, 0.12, 141, gurgles)]],
  ['fire', [() => bed(11, 0.18, 151, flame), () => events(17, 0.26, 161, crackles)]],
  ['cicadas', [() => bed(13, 0.11, 171, cicadaChorus), () => events(19, 0.13, 181, cicadaSong)]],
  [
    'windchime',
    [() => bed(13, 0.1, 191, blow(260, 300, 0.9)), () => events(23, 0.16, 201, windchimes)],
  ],
  // 1 つ目は、余韻が消えたときに音が切れたように聞こえないための、ごく小さい空気の音
  ['musicbox', [() => bed(13, 0.022, 211, air(600)), () => events(24, 0.21, 221, musicbox)]],
  ['matsuri', [() => bed(13, 0.03, 231, air(700)), () => events(16, 0.36, 241, matsuri)]],
  ['sleigh', [() => bed(13, 0.022, 251, air(600)), () => events(24, 0.24, 261, sleigh)]],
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
  const onMessage = (event) => {
    if (event.origin !== window.location.origin || event.data?.type !== QUIET_MESSAGE) return;
    quiet = true;
    update();
  };
  const reopen = () => {
    quiet = false;
    update();
  };
  update();
  document.addEventListener('visibilitychange', update);
  window.addEventListener('message', onMessage);
  window.addEventListener('pointerup', reopen);
  const stop = () => {
    document.removeEventListener('visibilitychange', update);
    window.removeEventListener('message', onMessage);
    window.removeEventListener('pointerup', reopen);
  };
  return { node: gate, reopen, stop };
}
