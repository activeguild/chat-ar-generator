import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSceneSound } from '../../../runtime/scene-sound.js';
import { itConfig } from '../../../test/imageTrackingConfig';
import { AMBIENT_SOUNDS, type AmbientSound } from '../ar360/config';
import { nextRequests } from '../chat/nextRequests';
import { keepPartFeatures } from '../chat/partFeatures';
import { type ImageTrackingConfig, parseImageTrackingConfig } from './config';
import { removePart, setPartSound } from './editing';
import { renderImageTrackingPage } from './page';

const at = { x: 0, y: 0, z: 0, size: 1, tilt: 0, appear: 'fade' } as const;
/** 音の出る部品の無い設定 */
function make(
  ambientSound?: AmbientSound,
  sound: ImageTrackingConfig['ui']['sound'] = 'none',
): ImageTrackingConfig {
  return {
    ...itConfig,
    parts: [{ type: 'image', file: 'image-1.jpg', ...at }],
    features: { ...itConfig.features, ...(ambientSound !== undefined && { ambientSound }) },
    lp: { ...itConfig.lp, blocks: [{ type: 'howTo' }, { type: 'button', text: '始める' }] },
    ui: { sound },
  };
}

describe('環境音の設定（image-tracking-ambient-sound.md の R1・R4・R9・R10）', () => {
  it('360 度と同じ種類だけを受け付ける', () => {
    for (const ambientSound of [undefined, ...AMBIENT_SOUNDS]) {
      const config = make(ambientSound);
      expect(parseImageTrackingConfig(config)).toEqual({ ok: true, config });
    }
    const crowd = { ...make(), features: { ...make().features, ambientSound: 'crowd' } };
    expect(parseImageTrackingConfig(crowd)).toMatchObject({
      ok: false,
      errors: [expect.stringMatching(/^features\.ambientSound: /)],
    });
  });

  it('環境音だけでも音のボタンを出せる。どの音も無ければ断る', () => {
    expect(parseImageTrackingConfig(make('rain', 'bottom')).ok).toBe(true);
    expect(parseImageTrackingConfig(make('none', 'top'))).toEqual({
      ok: false,
      errors: [
        'ui.sound: 音のボタンは、動画か声のある部品か、押したときの音（features.tapSound）か、環境音（features.ambientSound）があるときだけ出せます',
      ],
    });
  });

  it('省いた値は、引き継いだ後の値で音のボタンを確かめる', () => {
    const previous = make('rain').features;
    expect(parseImageTrackingConfig(make(undefined, 'bottom'), previous).ok).toBe(true);
    expect(parseImageTrackingConfig(make('none', 'bottom'), previous).ok).toBe(false);
  });

  it('省いた書き出しでは前の値を残し、消し方を伝える', () => {
    const notice =
      'features.ambientSound（rain）は書かれていなかったので、前の値を残しました。環境音を消すときは features.ambientSound に "none" を書いてください。';
    expect(keepPartFeatures(make('rain').features, make().features)).toEqual({
      features: make('rain').features,
      notice,
    });
    // 押したときの音と両方を省いたら、両方を残して両方を伝える
    const both = { ...make('rain').features, tapSound: 'bell' } as const;
    const kept = keepPartFeatures(both, make().features);
    expect(kept.features).toEqual(both);
    expect(kept.notice).toContain('features.tapSound（bell）');
    expect(kept.notice).toContain(notice);
  });

  it('書いた値はそのまま使い、前が無い・なしなら伝えない', () => {
    for (const next of ['none', 'waves'] as const) {
      const { features } = make(next);
      expect(keepPartFeatures(make('rain').features, features)).toEqual({ features, notice: '' });
    }
    for (const previous of [null, make().features, make('none').features]) {
      const { features } = make();
      expect(keepPartFeatures(previous, features)).toEqual({ features, notice: '' });
    }
  });

  it('次に頼めることは、環境音も動画・声も無いときだけ出す', () => {
    const wanted = (config: ImageTrackingConfig) =>
      nextRequests(config).some((r) => r.label === '絵に合う音を流す');
    expect(wanted(make())).toBe(true);
    expect(wanted(make('none'))).toBe(true);
    expect(wanted(make('birds'))).toBe(false);
    const video = { type: 'video', file: 'video-1.mp4', fitImage: true, loop: true } as const;
    expect(wanted({ ...make(), parts: [{ ...video, ...at }] })).toBe(false);
    const narration = { type: 'narration', file: 'audio-1.mp3', ...at } as const;
    expect(wanted({ ...make(), parts: [...make().parts, narration] })).toBe(false);
  });
});

describe('編集画面（R8）', () => {
  it('「なし」にしてほかに音が無ければ、音のボタンも出さない', () => {
    expect(setPartSound(make('rain', 'bottom'), { ambientSound: 'none' })).toEqual(
      make('none', 'none'),
    );
    expect(setPartSound(make('rain', 'bottom'), { ambientSound: 'birds' })).toEqual(
      make('birds', 'bottom'),
    );
    const both: ImageTrackingConfig = {
      ...make('rain', 'top'),
      features: { ...make('rain').features, tapSound: 'bell' },
    };
    expect(setPartSound(both, { ambientSound: 'none' }).ui.sound).toBe('top');
    expect(setPartSound(both, { tapSound: 'none' }).ui.sound).toBe('top');
  });

  it('動画を消しても、環境音があれば音のボタンを残す', () => {
    const config: ImageTrackingConfig = {
      ...itConfig,
      features: { ...itConfig.features, ambientSound: 'rain' },
      ui: { sound: 'top' },
    };
    expect(removePart(config, 0).ui.sound).toBe('top');
  });
});

describe('使い方（R7）', () => {
  it('音が流れることを書き、音のボタンがあれば消し方も書く', () => {
    expect(renderImageTrackingPage(make())).not.toContain('景色の音が流れます');
    expect(renderImageTrackingPage(make('none'))).not.toContain('景色の音が流れます');
    expect(renderImageTrackingPage(make('waves'))).toContain(
      '画像が見えている間、景色の音が流れます。',
    );
    expect(renderImageTrackingPage(make('waves', 'top'))).toContain(
      '画像が見えている間、景色の音が流れます（「音あり」を押すと消せます）。',
    );
    // ambient-music.md の R5
    for (const music of ['musicbox', 'matsuri', 'sleigh'] as const) {
      const page = renderImageTrackingPage(make(music, 'top'));
      expect(page).toContain('画像が見えている間、曲が流れます（「音あり」を押すと消せます）。');
      expect(page).not.toContain('景色の音');
    }
  });
});

describe('環境音を鳴らす（R2〜R6・R12）', () => {
  /** 全体の大きさを変えた記録（行き先と、変わる速さ） */
  let levels: { to: number; seconds: number }[];
  /** 隠れている間・編集画面を開いたときに 0 になる、環境音の口 */
  let gate: { value: number };
  let sources: number;
  let contexts: number;
  let closed: number;

  beforeEach(() => {
    vi.useFakeTimers();
    levels = [];
    sources = 0;
    contexts = 0;
    closed = 0;
    vi.stubGlobal(
      'AudioContext',
      class {
        state = 'running';
        currentTime = 0;
        destination = {};
        constructor() {
          contexts += 1;
        }
        resume = () => Promise.resolve();
        close = () => {
          closed += 1;
          return Promise.resolve();
        };
        createBuffer = () => ({ duration: 1, copyToChannel: vi.fn() });
        createBufferSource = () => ({
          connect: vi.fn(),
          start: () => {
            sources += 1;
          },
        });
        output: unknown = null;
        createGain = () => {
          const gain = {
            value: 1,
            setTargetAtTime: (to: number, _at: number, seconds: number) =>
              levels.push({ to, seconds }),
            setValueAtTime: vi.fn(),
            linearRampToValueAtTime: vi.fn(),
          };
          const node = {
            gain,
            connect: (to: unknown) => {
              if (to === this.destination) this.output = node;
              else if (to === this.output) gate = gain;
            },
          };
          return node;
        };
      },
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  type Media = {
    paused: boolean;
    muted: boolean;
    audioTracks?: { length: number };
    mozHasAudio?: boolean;
    webkitAudioDecodedByteCount?: number;
  };
  const playing: Media = { paused: false, muted: false };
  function open(options: { media?: Media[]; isOn?: () => boolean; sound?: AmbientSound } = {}) {
    const { media = [], isOn = () => true, sound = 'waves' } = options;
    const scene = createSceneSound({ sound, media, isOn });
    scene.start();
    vi.runAllTimers();
    return scene;
  }

  it('見えると大きくなり、見失うと消え、見つけ直すとまた流れる', () => {
    const scene = open();
    expect(sources).toBeGreaterThan(0);
    scene.update(false);
    expect(levels).toEqual([]);
    scene.update(true);
    scene.update(true);
    scene.update(false);
    scene.update(true);
    expect(levels.map(({ to }) => to)).toEqual([0.7, 0, 0.7]);
    expect(contexts).toBe(1);
    // 変わり終えるのは、およそ 3 倍の時間
    expect(levels.map(({ seconds }) => seconds * 3)).toEqual([1.5, expect.closeTo(0.9, 5), 1.5]);
    scene.stop();
  });

  it('動画・声が聞こえている間だけ、約 1/3 にする', () => {
    const media: Media[] = [playing];
    const scene = open({ media });
    scene.update(true);
    expect(levels.at(-1)?.to).toBeCloseTo(0.7 / 3, 5);
    for (const quiet of [
      { ...playing, paused: true },
      { ...playing, muted: true },
      { ...playing, audioTracks: { length: 0 } },
      { ...playing, mozHasAudio: false },
      { ...playing, webkitAudioDecodedByteCount: 0 },
    ]) {
      media.splice(0, 1, quiet);
      scene.update(true);
      expect(levels.at(-1)?.to).toBe(0.7);
      media.splice(0, 1, {
        ...playing,
        audioTracks: { length: 1 },
        webkitAudioDecodedByteCount: 0,
      });
      scene.update(true);
      expect(levels.at(-1)?.to).toBeCloseTo(0.7 / 3, 5);
    }
    scene.stop();
  });

  it('「音なし」にするとすぐ消え、「音あり」に戻すと流れる。編集画面を開いて止まった音も戻す', () => {
    let on = true;
    const scene = open({ isOn: () => on });
    scene.update(true);
    const slow = levels.at(-1)?.seconds ?? 0;
    on = false;
    scene.switched();
    expect(levels.at(-1)?.to).toBe(0);
    expect(levels.at(-1)?.seconds).toBeLessThan(slow / 10);
    const data = { type: 'ar-quiet' };
    window.dispatchEvent(new MessageEvent('message', { data, origin: window.location.origin }));
    expect(gate.value).toBe(0);
    on = true;
    scene.switched();
    expect(levels.at(-1)?.to).toBe(0.7);
    expect(gate.value).toBe(1);
    scene.stop();
  });

  it('見えていない間に「音あり」に戻しても鳴らさない', () => {
    const scene = open();
    scene.switched();
    expect(levels).toEqual([]);
    scene.stop();
  });

  it('ページが隠れている間は止める', () => {
    const scene = open();
    scene.update(true);
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(gate.value).toBe(0);
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(gate.value).toBe(1);
    scene.stop();
  });

  it('止めた後は、見えても押しても鳴らさない', () => {
    const scene = open();
    scene.stop();
    scene.stop();
    expect(closed).toBe(1);
    scene.update(true);
    scene.switched();
    scene.start();
    expect(levels).toEqual([]);
    expect(contexts).toBe(1);

    const never = createSceneSound({ sound: 'waves', media: [], isOn: () => true });
    never.stop();
    never.start();
    expect(contexts).toBe(1);
  });

  it('選んでいなければ、音の準備もしない', () => {
    const scene = open({ sound: 'none' });
    scene.update(true);
    scene.switched();
    scene.stop();
    expect(contexts).toBe(0);
  });

  it('音の準備の途中で失敗しても、体験を止めない', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const failure = new Error('failed');
    vi.stubGlobal(
      'AudioContext',
      class {
        createGain() {
          throw failure;
        }
      },
    );
    const scene = open();
    scene.update(true);
    scene.switched();
    scene.stop();
    expect(console.warn).toHaveBeenCalledExactlyOnceWith(failure);
  });

  it('音を使えないブラウザでは、誤りを出さず、試し直さない', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('AudioContext', undefined);
    const scene = open();
    scene.start();
    scene.update(true);
    scene.switched();
    scene.stop();
    expect(console.warn).toHaveBeenCalledTimes(1);
  });
});
