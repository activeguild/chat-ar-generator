import { describe, expect, it, vi } from 'vitest';
import {
  createSoundGate,
  playAmbientSound,
  renderAmbientSound,
  SOUND_RATE,
} from '../../../runtime/ambient-sound.js';
import { AMBIENT_SOUNDS } from '../ar360/config';

const SOUNDS = AMBIENT_SOUNDS.filter((sound) => sound !== 'none');

function peakOf(samples: Float32Array): number {
  let peak = 0;
  for (const v of samples) peak = Math.max(peak, Math.abs(v));
  return peak;
}

function rms(samples: Float32Array, from = 0, to = samples.length): number {
  let sum = 0;
  for (let i = from; i < to; i++) sum += (samples[i] as number) ** 2;
  return Math.sqrt(sum / (to - from));
}

/** 高い音ほど大きくなる目安（0 を横切る回数から数えた周波数） */
function crossings(samples: Float32Array): number {
  let count = 0;
  for (let i = 1; i < samples.length; i++) {
    if ((samples[i - 1] as number) < 0 !== (samples[i] as number) < 0) count++;
  }
  return (count / 2 / samples.length) * SOUND_RATE;
}

type Layers = [[Float32Array, Float32Array], [Float32Array, Float32Array]];
/** 波形の計算は 1 種類で 0.1 秒を超えるので、1 回だけ作って使い回す */
const rendered = new Map<string, Layers>();
function layersOf(sound: string): Layers {
  const made = rendered.get(sound) ?? (renderAmbientSound(sound) as Layers);
  rendered.set(sound, made);
  return made;
}

describe('環境音の波形（ar360-ambient-sound.md の R2・R3）', () => {
  it.each(SOUNDS)('%s は、立体音響の音（0.45）より小さく、聞こえる大きさで作る', (sound) => {
    const layers = layersOf(sound);
    expect(layers.length).toBeGreaterThan(1);
    let total = 0;
    for (const channels of layers) {
      expect(channels).toHaveLength(2);
      const peak = Math.max(...channels.map(peakOf));
      expect(Number.isFinite(peak)).toBe(true);
      expect(peak).toBeGreaterThan(0.02);
      total += peak;
    }
    expect(total).toBeLessThanOrEqual(0.45);
  });

  it.each(SOUNDS)('%s は、くり返しの継ぎ目で波形が跳ばない', (sound) => {
    for (const [layer, channels] of layersOf(sound).entries()) {
      for (const samples of channels) {
        // 継ぎ目の段差が、途中にふつうにある段差（実効値の 3 倍まで）に収まる
        const steps = (samples as Float32Array).map((v, i) =>
          i === 0 ? 0 : v - (samples[i - 1] as number),
        );
        const seam = Math.abs((samples[0] as number) - (samples[samples.length - 1] as number));
        expect(seam).toBeLessThanOrEqual(rms(steps) * 3);
        // 鳴り続ける層（1 つ目）は、継ぎ目の前後で無音にならない
        const near = Math.round(SOUND_RATE * 0.25);
        const joint = Math.min(rms(samples, 0, near), rms(samples, samples.length - near));
        if (layer === 0) expect(joint).toBeGreaterThan(rms(samples) * 0.1);
      }
    }
  });

  it.each(SOUNDS)('%s は、長さの違う層を重ねて、同じくり返しに聞こえにくくする', (sound) => {
    const seconds = layersOf(sound).map(([left]) => left.length / SOUND_RATE);
    expect(new Set(seconds).size).toBe(seconds.length);
    for (const s of seconds) expect(s).toBeGreaterThanOrEqual(7);
  });

  it('波は寄せて返す（大きい所と小さい所がある）。雨は同じ大きさで降り続ける', () => {
    const swing = (sound: string) => {
      const [left] = layersOf(sound)[0] as [Float32Array, Float32Array];
      const step = SOUND_RATE / 2;
      const parts = Array.from({ length: Math.floor(left.length / step) }, (_, i) =>
        rms(left, i * step, (i + 1) * step),
      );
      return Math.max(...parts) / Math.min(...parts);
    };
    expect(swing('waves')).toBeGreaterThan(3);
    expect(swing('rain')).toBeLessThan(1.5);
  });

  it('水の中・風は低く、雨は高い', () => {
    const pitch = (sound: string) => crossings(layersOf(sound)[0][0]);
    expect(pitch('underwater')).toBeLessThan(400);
    expect(pitch('wind')).toBeLessThan(900);
    expect(pitch('rain')).toBeGreaterThan(1500);
  });

  // ambient-sound-kinds.md の R2
  /** 0.05 秒ごとの大きさ（左右を合わせる） */
  const loudness = ([left, right]: [Float32Array, Float32Array]) => {
    const step = Math.round(SOUND_RATE * 0.05);
    return Array.from({ length: Math.floor(left.length / step) }, (_, i) =>
      Math.hypot(rms(left, i * step, (i + 1) * step), rms(right, i * step, (i + 1) * step)),
    );
  };

  it('川のせせらぎは、途切れずに流れ、雨より低い', () => {
    const [flow] = layersOf('stream');
    const loud = loudness(flow);
    expect(Math.max(...loud) / Math.min(...loud)).toBeLessThan(4);
    expect(crossings(flow[0])).toBeGreaterThan(500);
    expect(crossings(flow[0])).toBeLessThan(crossings(layersOf('rain')[0][0]) * 0.7);
  });

  it('たき火は、低く燃える音の上で、短くはぜる音が間を空けて鳴る', () => {
    const [flame, crackle] = layersOf('fire');
    expect(crossings(flame[0])).toBeLessThan(700);
    const loud = loudness(crackle);
    const top = Math.max(...loud);
    const quiet = loud.filter((v) => v < top * 0.1).length / loud.length;
    expect(quiet).toBeGreaterThan(0.4);
    expect(quiet).toBeLessThan(0.95);
  });

  it('セミの声は、鳴き続ける高い声と、鳴いては休む声を重ねる', () => {
    const [chorus, song] = layersOf('cicadas');
    expect(crossings(chorus[0])).toBeGreaterThan(3000);
    const steady = loudness(chorus);
    expect(Math.min(...steady)).toBeGreaterThan(Math.max(...steady) * 0.1);
    const loud = loudness(song);
    expect(loud.filter((v) => v < 0.001).length / loud.length).toBeGreaterThan(0.1);
  });

  it('風鈴は、鳴った後に長く余韻を引いて、静かに消える', () => {
    const [, chimes] = layersOf('windchime');
    const loud = loudness(chimes);
    const top = loud.indexOf(Math.max(...loud));
    const after = (seconds: number) => loud[(top + seconds * 20) % loud.length] as number;
    expect(after(0.5)).toBeGreaterThan((loud[top] as number) * 0.1);
    // どの風のまとまりも、次が鳴るまでに消える
    const marks = loud.map((v) => (v < (loud[top] as number) * 0.05 ? '-' : '#')).join('');
    // くり返しの途中から数えると、始まりと終わりの静かな所が分かれるので、いちばん大きい所から見る
    const quiet = (marks.slice(top) + marks.slice(0, top)).match(/-{6,}/g);
    expect(quiet).toHaveLength(4);
    // 鳴った直後の 0.5 秒は、澄んだ高い音（低い所で鳴ると鐘に聞こえる）
    const from = Math.round(top * 0.05 * SOUND_RATE);
    const ring = crossings(chimes[0].slice(from, from + SOUND_RATE / 2));
    expect(ring).toBeGreaterThan(2000);
    expect(ring).toBeLessThan(3500);
  });

  // ambient-music.md の R2・R3
  /** from 秒から seconds 秒の間の、freq の高さの強さ */
  const strength = (samples: Float32Array, from: number, seconds: number, freq: number) => {
    const start = Math.round(from * SOUND_RATE);
    const count = Math.round(seconds * SOUND_RATE);
    let re = 0;
    let im = 0;
    for (let i = 0; i < count; i++) {
      const v = samples[(start + i) % samples.length] as number;
      const angle = (Math.PI * 2 * freq * i) / SOUND_RATE;
      re += v * Math.cos(angle);
      im += v * Math.sin(angle);
    }
    return Math.hypot(re, im) / count;
  };
  const midi = (note: number) => 440 * 2 ** ((note - 69) / 12);
  /** 拍の頭から seconds 秒で、いちばん強い半音（60 = ド） */
  const loudestNote = (samples: Float32Array, at: number, seconds: number) => {
    const notes = Array.from({ length: 37 }, (_, i) => 60 + i);
    const power = notes.map((note) => strength(samples, at, seconds, midi(note)));
    return notes[power.indexOf(Math.max(...power))] as number;
  };
  const mix = ([left, right]: [Float32Array, Float32Array]) =>
    left.map((v, i) => v + (right[i] as number));

  it('曲の長さは拍の間隔の整数倍で、くり返しても拍がずれない', () => {
    for (const [sound, seconds, beat] of [
      ['musicbox', 24, 0.5],
      ['matsuri', 16, 0.5],
      ['sleigh', 24, 0.5],
    ] as const) {
      const [, tune] = layersOf(sound);
      expect(tune[0].length / SOUND_RATE).toBe(seconds);
      expect((seconds / beat) % 1).toBe(0);
    }
  });

  it('曲は、いままでの環境音のいちばん小さい音といちばん大きい音の間の大きさ（ambient-music.md の R4）', () => {
    const tunes = ['musicbox', 'matsuri', 'sleigh'];
    /** 低い音は同じ振れ幅でも小さく聞こえるので、300 Hz より下を弱めてから、静かな間を除いて測る */
    const audible = (samples: Float32Array) => {
      const keep = 1 / (1 + (Math.PI * 2 * 300) / SOUND_RATE);
      let last = 0;
      let out = 0;
      return samples.map((v) => {
        out = keep * (out + v - last);
        last = v;
        return out;
      });
    };
    const heard = (sound: string) =>
      Math.hypot(
        ...layersOf(sound).map(([left, right]) => {
          const loud = loudness([audible(left), audible(right)]).sort((a, b) => b - a);
          const half = loud.slice(0, loud.length / 2);
          return Math.hypot(...half) / Math.sqrt(half.length);
        }),
      );
    const known = SOUNDS.filter((sound) => !tunes.includes(sound)).map(heard);
    for (const tune of tunes) {
      const loud = heard(tune);
      expect(loud).toBeGreaterThan(Math.min(...known));
      expect(loud).toBeLessThan(Math.max(...known));
    }
  });

  it('オルゴールは、0.5 秒ごとの拍で鳴り始め、くり返しをまたいでも間隔が変わらない（ambient-music.md の R3）', () => {
    const both = mix(layersOf('musicbox')[1]);
    const around = (at: number) => {
      const start = Math.round(at * SOUND_RATE) + both.length;
      const count = Math.round(SOUND_RATE * 0.03);
      return rms(
        Float32Array.from({ length: count }, (_, i) => both[(start + i) % both.length] as number),
      );
    };
    /** 前後の大きさの比。鳴り始めで大きくなる */
    const attack = (at: number) => around(at + 0.015) / around(at - 0.03);
    // 24 秒より先は、くり返しの 2 回目の始め
    for (let beat = 0; beat <= 50; beat++) {
      expect(attack(beat * 0.5)).toBeGreaterThan(1.15);
      expect(attack(beat * 0.5 + 0.25)).toBeLessThan(1.15);
    }
  });

  it('オルゴールは、ヘ長調の澄んだ高い音が、途切れずに続く', () => {
    const [, tune] = layersOf('musicbox');
    const both = mix(tune);
    const F_MAJOR = [5, 7, 9, 10, 0, 2, 4];
    const heard = new Set<number>();
    for (let beat = 0; beat < 48; beat++) {
      const note = loudestNote(both, beat * 0.5 + 0.02, 0.4);
      expect(F_MAJOR).toContain(note % 12);
      heard.add(note);
    }
    expect(heard.size).toBeGreaterThan(6);
    const energy = (from: number, to: number) =>
      Array.from({ length: to - from }, (_, i) => strength(tune[0], 0, 24, midi(from + i)) ** 2);
    const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
    // 72 は 523 Hz のド
    expect(sum(energy(72, 97))).toBeGreaterThan(sum(energy(48, 72)));
    const loud = loudness(tune);
    expect(Math.min(...loud)).toBeGreaterThan(Math.max(...loud) * 0.02);
  });

  it('お祭りの太鼓は、2 秒ごとに低いドンが鳴り、打つ間に静かな所がある', () => {
    const [, drums] = layersOf('matsuri');
    const both = mix(drums);
    const low = (at: number) =>
      Math.max(...[90, 110, 130, 150].map((freq) => strength(both, at, 0.1, freq)));
    for (let bar = 0; bar < 8; bar++) {
      expect(low(bar * 2)).toBeGreaterThan(low(bar * 2 + 1.89) * 3);
    }
    const loud = loudness(drums);
    const quiet = loud.filter((v) => v < Math.max(...loud) * 0.1).length / loud.length;
    expect(quiet).toBeGreaterThan(0.2);
  });

  it('冬の鈴は、0.25 秒ごとの高い鈴の上で、ト長調のふしが鳴る', () => {
    const [, tune] = layersOf('sleigh');
    const both = mix(tune);
    /** 鈴の高さ（4000 Hz より上）の強さ */
    const bells = (at: number, seconds: number) =>
      Math.max(
        ...[4650, 5480, 6310, 7240, 8150, 9120].map((freq) => strength(both, at, seconds, freq)),
      );
    for (let i = 0; i < 96; i++) {
      expect(bells(i * 0.25, 0.06)).toBeGreaterThan(bells(i * 0.25 + 0.18, 0.06) * 3);
    }
    const G_MAJOR = [7, 9, 11, 0, 2, 4, 6];
    for (let beat = 0; beat < 48; beat++) {
      expect(G_MAJOR).toContain(loudestNote(both, beat * 0.5 + 0.02, 0.4) % 12);
    }
  });
});

function fakeContext() {
  const sources: { buffer: unknown; loop: boolean; start: ReturnType<typeof vi.fn> }[] = [];
  const gain = {
    gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
    connect: vi.fn(),
  };
  return {
    state: 'running',
    currentTime: 5,
    sources,
    gain,
    createGain: () => gain,
    createBuffer: vi.fn((channels: number, length: number, rate: number) => ({
      channels,
      length,
      rate,
      copyToChannel: vi.fn(),
    })),
    createBufferSource: () => {
      const source = { buffer: null, loop: false, connect: vi.fn(), start: vi.fn() };
      sources.push(source);
      return source;
    },
    suspend: vi.fn(() => Promise.resolve()),
    resume: vi.fn(() => Promise.resolve()),
  };
}

describe('環境音を流す', () => {
  it('2 秒かけて大きくし、どの層もくり返す', () => {
    vi.useFakeTimers();
    const actx = fakeContext();
    const master = {};
    playAmbientSound(actx, 'waves', master);
    // 開始ボタンを押した処理を待たせないよう、波形は後で作る
    expect(actx.sources).toHaveLength(0);
    vi.runAllTimers();
    const layers = renderAmbientSound('waves');
    expect(actx.sources).toHaveLength(layers.length);
    for (const source of actx.sources) {
      expect(source.loop).toBe(true);
      expect(source.start).toHaveBeenCalledTimes(1);
    }
    expect(actx.createBuffer.mock.calls).toEqual(
      layers.map(([left]) => [2, left.length, SOUND_RATE]),
    );
    expect(actx.gain.connect).toHaveBeenCalledWith(master);
    expect(actx.gain.gain.setValueAtTime).toHaveBeenCalledWith(0, 5);
    expect(actx.gain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(1, 7);
    vi.useRealTimers();
  });

  it('なし・知らない種類では、何も作らない', () => {
    vi.useFakeTimers();
    for (const sound of ['none', undefined, 'crowd', 'constructor']) {
      const actx = fakeContext();
      playAmbientSound(actx, sound, {});
      vi.runAllTimers();
      expect(actx.sources).toHaveLength(0);
    }
    vi.useRealTimers();
  });

  it('音を作れなくても、体験を止めない', () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const actx = fakeContext();
    const failure = new Error('no buffer');
    actx.createBuffer.mockImplementation(() => {
      throw failure;
    });
    playAmbientSound(actx, 'rain', {});
    expect(() => vi.runAllTimers()).not.toThrow();
    expect(warn).toHaveBeenCalledWith(failure);
    vi.useRealTimers();
  });
});

describe('環境音を止める（R5・R14）', () => {
  function open(actx = fakeContext()) {
    const gate = { gain: { value: 9 }, connect: vi.fn() };
    const master = {};
    const { node, reopen, stop } = createSoundGate({ ...actx, createGain: () => gate }, master);
    expect(node).toBe(gate);
    expect(gate.connect).toHaveBeenCalledWith(master);
    return { gate, reopen, stop, actx };
  }
  const setHidden = (hidden: boolean) => {
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(hidden);
    document.dispatchEvent(new Event('visibilitychange'));
  };
  const send = (data: unknown, origin = window.location.origin) =>
    window.dispatchEvent(new MessageEvent('message', { data, origin }));
  const press = () => window.dispatchEvent(new Event('pointerup'));

  it('隠れている間だけ音量を 0 にし、時計は止めない（ほかの音がたまって一度に鳴らない）', () => {
    const { gate, stop, actx } = open();
    expect(gate.gain.value).toBe(1);
    setHidden(true);
    expect(gate.gain.value).toBe(0);
    expect(actx.suspend).not.toHaveBeenCalled();
    setHidden(false);
    expect(gate.gain.value).toBe(1);
    stop();
    setHidden(true);
    expect(gate.gain.value).toBe(1);
  });

  it('編集画面を開いた知らせで止め、次にページを押すまで鳴らさない。ほかのサイトからの知らせでは止めない', () => {
    const { gate, stop } = open();
    send({ type: 'ar-quiet' }, 'https://example.com');
    send({ type: 'other' });
    send(null);
    expect(gate.gain.value).toBe(1);
    send({ type: 'ar-quiet' });
    expect(gate.gain.value).toBe(0);
    setHidden(true);
    setHidden(false);
    expect(gate.gain.value).toBe(0);
    press();
    expect(gate.gain.value).toBe(1);
    stop();
    send({ type: 'ar-quiet' });
    expect(gate.gain.value).toBe(1);
  });

  it('音のボタンをキーで押したとき（pointerup が来ない）も、流し直せる', () => {
    const { gate, reopen, stop } = open();
    send({ type: 'ar-quiet' });
    reopen();
    expect(gate.gain.value).toBe(1);
    stop();
  });
});
