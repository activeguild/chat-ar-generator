import { describe, expect, it, vi } from 'vitest';
import {
  pauseWhileHidden,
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

describe('環境音の波形（ar360-ambient-sound.md の R2・R3）', () => {
  it.each(SOUNDS)('%s は、立体音響の音（0.45）より小さく、聞こえる大きさで作る', (sound) => {
    const layers = renderAmbientSound(sound);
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
    for (const [layer, channels] of renderAmbientSound(sound).entries()) {
      for (const samples of channels) {
        // 継ぎ目の段差が、途中にふつうにある段差の範囲に収まる
        let largest = 0;
        for (let i = 1; i < samples.length; i++) {
          largest = Math.max(
            largest,
            Math.abs((samples[i] as number) - (samples[i - 1] as number)),
          );
        }
        const seam = Math.abs((samples[0] as number) - (samples[samples.length - 1] as number));
        expect(seam).toBeLessThanOrEqual(largest);
        // 鳴り続ける層（1 つ目）は、継ぎ目の前後で無音にならない
        const near = Math.round(SOUND_RATE * 0.25);
        const joint = Math.min(rms(samples, 0, near), rms(samples, samples.length - near));
        if (layer === 0) expect(joint).toBeGreaterThan(rms(samples) * 0.1);
      }
    }
  });

  it.each(SOUNDS)('%s は、長さの違う層を重ねて、同じくり返しに聞こえにくくする', (sound) => {
    const seconds = renderAmbientSound(sound).map(([left]) => left.length / SOUND_RATE);
    expect(new Set(seconds).size).toBe(seconds.length);
    for (const s of seconds) expect(s).toBeGreaterThanOrEqual(7);
  });

  it('波は寄せて返す（大きい所と小さい所がある）。雨は同じ大きさで降り続ける', () => {
    const swing = (sound: string) => {
      const [left] = renderAmbientSound(sound)[0] as [Float32Array, Float32Array];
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
    const pitch = (sound: string) =>
      crossings((renderAmbientSound(sound)[0] as [Float32Array, Float32Array])[0]);
    expect(pitch('underwater')).toBeLessThan(400);
    expect(pitch('wind')).toBeLessThan(900);
    expect(pitch('rain')).toBeGreaterThan(1500);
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

describe('隠れたページでは止める（R5）', () => {
  const setHidden = (hidden: boolean) => {
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(hidden);
    document.dispatchEvent(new Event('visibilitychange'));
  };

  it('隠れたら止め、戻ったら鳴らす', () => {
    const actx = fakeContext();
    const stop = pauseWhileHidden(actx, () => true);
    setHidden(true);
    expect(actx.suspend).toHaveBeenCalledTimes(1);
    expect(actx.resume).not.toHaveBeenCalled();
    setHidden(false);
    expect(actx.resume).toHaveBeenCalledTimes(1);
    stop();
    setHidden(true);
    expect(actx.suspend).toHaveBeenCalledTimes(1);
  });

  it('「音なし」にしていたら、戻っても鳴らさない', () => {
    const actx = fakeContext();
    const stop = pauseWhileHidden(actx, () => false);
    setHidden(true);
    setHidden(false);
    expect(actx.resume).not.toHaveBeenCalled();
    stop();
  });

  it('戻っても端末に止められたままなら、次に画面を押したときに鳴らす', () => {
    const actx = fakeContext();
    let on = true;
    const stop = pauseWhileHidden(actx, () => on);
    window.dispatchEvent(new Event('pointerup'));
    expect(actx.resume).not.toHaveBeenCalled();
    actx.state = 'interrupted';
    window.dispatchEvent(new Event('pointerup'));
    expect(actx.resume).toHaveBeenCalledTimes(1);
    on = false;
    window.dispatchEvent(new Event('pointerup'));
    expect(actx.resume).toHaveBeenCalledTimes(1);
    stop();
    on = true;
    window.dispatchEvent(new Event('pointerup'));
    expect(actx.resume).toHaveBeenCalledTimes(1);
  });

  it('止める・戻すのを端末に断られても、誤りを外に出さない', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const actx = fakeContext();
    const refused = new Error('refused');
    actx.suspend.mockRejectedValue(refused);
    const stop = pauseWhileHidden(actx, () => true);
    setHidden(true);
    await vi.waitFor(() => expect(warn).toHaveBeenCalledWith(refused));
    stop();
  });
});
