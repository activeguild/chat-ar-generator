import { describe, expect, it, vi } from 'vitest';
import { SOUND_RATE } from '../../../runtime/ambient-sound.js';
import { createTapSound, renderTapSound, tapSoundPitch } from '../../../runtime/tap-sound.js';
import { editConfig } from '../../../test/editConfig';
import {
  AMBIENT_SOUNDS,
  type Ar360Config,
  keepOmitted,
  keptNotice,
  parseAr360Config,
  TAP_SOUNDS,
} from './config';
import { sameConfig } from './editing';
import { renderAr360Page } from './page';

const quiet = { spatialAudio: false, fireworks: false };
function make(
  features: Partial<Ar360Config['features']> = {},
  sound: Ar360Config['ui']['sound'] = 'none',
): Ar360Config {
  return {
    ...editConfig,
    lp: { ...editConfig.lp, blocks: [{ type: 'howTo' }, { type: 'button', text: '始める' }] },
    features: { ...editConfig.features, ...quiet, ...features },
    ui: { ...editConfig.ui, sound },
  };
}
const SOUNDS = TAP_SOUNDS.filter((sound) => sound !== 'none');

describe('押したときの音の設定（ar360-tap-sound.md の R1・R6・R9）', () => {
  it('決めた種類だけを受け付ける', () => {
    expect(TAP_SOUNDS).toEqual(['none', 'pop', 'bell', 'sparkle', 'water', 'drum', 'koto', 'coin']);
    for (const tapSound of TAP_SOUNDS) {
      const config = make({ tapSound });
      expect(parseAr360Config(config)).toEqual({ ok: true, config });
    }
    const piano = { ...make(), features: { ...make().features, tapSound: 'piano' } };
    expect(parseAr360Config(piano)).toMatchObject({
      ok: false,
      errors: [expect.stringMatching(/^features\.tapSound: /)],
    });
  });

  it('押したときの音だけでも音のボタンを出せる。どの音も無ければ断る', () => {
    expect(parseAr360Config(make({ tapSound: 'bell' }, 'bottom')).ok).toBe(true);
    expect(parseAr360Config(make({ tapSound: 'none' }, 'top'))).toEqual({
      ok: false,
      errors: [
        'ui.sound: 音のボタンは立体音響・花火・環境音・押したときの音・クリアの音のどれかを ON にしたときだけ出せます',
      ],
    });
  });

  it('省いた値は、引き継いだ後の値で音のボタンを確かめる', () => {
    const previous = make({ tapSound: 'bell' });
    expect(parseAr360Config(make({}, 'bottom'), previous).ok).toBe(true);
    expect(parseAr360Config(make({ tapSound: 'none' }, 'bottom'), previous).ok).toBe(false);
  });

  it('省いた書き出しでは前の値を残し、消し方を伝える', () => {
    const bell = make({ tapSound: 'bell' });
    expect(keepOmitted(bell, make())).toEqual(bell);
    expect(keptNotice(bell, make())).toBe(
      'features.tapSound（bell）は書かれていなかったので、前の値を残しました。押したときの音を消すときは features.tapSound に "none" を書いてください。',
    );
  });

  it('書いた値はそのまま使い、前が無い・なしなら伝えない', () => {
    const none = make({ tapSound: 'none' });
    expect(keepOmitted(make({ tapSound: 'bell' }), none)).toEqual(none);
    expect(keptNotice(make({ tapSound: 'bell' }), none)).toBe('');
    expect(keepOmitted(none, make())).toEqual(none);
    expect(keptNotice(none, make())).toBe('');
    expect(keepOmitted(make(), make())).toEqual(make());
  });

  it('「設定に無い」と「なし」は、変えていない扱いにする（R8）', () => {
    expect(sameConfig(make(), make({ tapSound: 'none' }))).toBe(true);
    expect(sameConfig(make(), make({ tapSound: 'koto' }))).toBe(false);
  });
});

describe('押したときの音のあるページ（R7）', () => {
  it('操作説明に音が鳴ることを書き、音のボタンがあれば消し方も書く', () => {
    const text = (config: Ar360Config) =>
      new DOMParser()
        .parseFromString(renderAr360Page(config), 'text/html')
        .querySelector('#start .lp-how')?.textContent;
    expect(text(make({ tapSound: 'bell' }, 'top'))).toContain(
      '物を押すと音が鳴ります（「音あり」を押すと消せます）。',
    );
    expect(text(make({ tapSound: 'bell' }))).toContain('物を押すと音が鳴ります。');
    for (const off of [make(), make({ tapSound: 'none' })]) {
      expect(text(off)).not.toContain('音が鳴ります');
    }
  });
});

describe('押したときの音の波形（R2・R3）', () => {
  it.each(SOUNDS)('%s は 2 秒までの短い音で、音が割れず、始まりと終わりに切れ目が無い', (sound) => {
    const samples: Float32Array = renderTapSound(sound);
    expect(samples.length).toBeGreaterThan(SOUND_RATE * 0.2);
    expect(samples.length).toBeLessThan(SOUND_RATE * 2);
    const loudest = samples.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
    expect(loudest).toBeGreaterThan(0.3);
    expect(loudest).toBeLessThanOrEqual(0.801);
    expect(Math.abs(samples[0] as number)).toBeLessThan(0.02);
    expect(Math.abs(samples.at(-1) as number)).toBeLessThan(0.002);
  });

  it('押してから 0.05 秒のうちに、はっきり聞こえる大きさになる', () => {
    for (const sound of SOUNDS) {
      const start = (renderTapSound(sound) as Float32Array).slice(0, SOUND_RATE * 0.05);
      const loudest = start.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
      expect(loudest, sound).toBeGreaterThan(0.2);
    }
  });

  it('知らない音は空にする', () => {
    expect(renderTapSound('piano')).toHaveLength(0);
  });

  it('環境音と同じ名前を使わない（取り違えると、別の音が鳴る）', () => {
    const ambient: readonly string[] = AMBIENT_SOUNDS;
    expect(SOUNDS.filter((sound) => ambient.includes(sound))).toEqual([]);
  });

  it('高さは 5 つ目まで上がり、6 つ目で始めに戻る。太鼓は変えない', () => {
    const steps = [0, 1, 2, 3, 4].map((i) => Number(tapSoundPitch('koto', i)));
    expect(steps[0]).toBe(1);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    expect(new Set(steps).size).toBe(5);
    expect(tapSoundPitch('koto', 5)).toBe(1);
    expect([0, 1, 4].map((i) => tapSoundPitch('drum', i))).toEqual([1, 1, 1]);
  });
});

describe('押したときの音を鳴らす（R2）', () => {
  function fakeAudio() {
    const sources: {
      playbackRate: { value: number };
      connect: ReturnType<typeof vi.fn>;
      start: ReturnType<typeof vi.fn>;
      stop: ReturnType<typeof vi.fn>;
    }[] = [];
    const volumes: {
      gain: { setTargetAtTime: ReturnType<typeof vi.fn> };
      connect: ReturnType<typeof vi.fn>;
    }[] = [];
    const actx = {
      currentTime: 4,
      createBuffer: vi.fn((_channels: number, length: number, rate: number) => ({
        duration: length / rate,
        copyToChannel: vi.fn(),
      })),
      createBufferSource: () => {
        const source = {
          playbackRate: { value: 1 },
          connect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn(),
        };
        sources.push(source);
        return source;
      },
      createGain: () => {
        const volume = { gain: { setTargetAtTime: vi.fn() }, connect: vi.fn() };
        volumes.push(volume);
        return volume;
      },
    };
    return { actx, sources, volumes };
  }

  it('押すたびに鳴らし、同じ物の前の音だけを止める', () => {
    const { actx, sources, volumes } = fakeAudio();
    const ear = {};
    const play = createTapSound(actx, 'bell');
    expect(play(ear, 0)).toBeCloseTo(1.4, 3);
    expect(sources[0]?.connect).toHaveBeenCalledExactlyOnceWith(volumes[0]);
    expect(volumes[0]?.connect).toHaveBeenCalledExactlyOnceWith(ear);
    play({}, 1);
    expect(sources.map((s) => s.playbackRate.value)).toEqual([1, 9 / 8]);
    expect(sources[0]?.stop).not.toHaveBeenCalled();
    play({}, 0);
    expect(volumes[0]?.gain.setTargetAtTime).toHaveBeenCalledExactlyOnceWith(0, 4, 0.01);
    expect(sources[0]?.stop).toHaveBeenCalledExactlyOnceWith(4.06);
    expect(sources[1]?.stop).not.toHaveBeenCalled();
    expect(sources[2]?.start).toHaveBeenCalledExactlyOnceWith(4);
    // 波形の計算は 1 回だけ。押すたびに計算すると、音が遅れる
    expect(actx.createBuffer).toHaveBeenCalledTimes(1);
  });
});
