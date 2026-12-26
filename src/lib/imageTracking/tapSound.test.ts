import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPressSound } from '../../../runtime/press-sound.js';
import { tapSoundPitch } from '../../../runtime/tap-sound.js';
import { itConfig } from '../../../test/imageTrackingConfig';
import { TAP_SOUNDS, type TapSound } from '../ar360/config';
import { nextRequests } from '../chat/nextRequests';
import { keepPartFeatures } from '../chat/partFeatures';
import { type ImageTrackingConfig, parseImageTrackingConfig } from './config';
import { removePart, setPartSound } from './editing';
import { renderImageTrackingPage } from './page';

const at = { x: 0, y: 0, z: 0, size: 1, tilt: 0, appear: 'fade' } as const;
/** 音の出る部品の無い設定 */
function make(
  tapSound?: TapSound,
  sound: ImageTrackingConfig['ui']['sound'] = 'none',
): ImageTrackingConfig {
  return {
    ...itConfig,
    parts: [{ type: 'image', file: 'image-1.jpg', ...at }],
    features: { ...itConfig.features, ...(tapSound !== undefined && { tapSound }) },
    lp: { ...itConfig.lp, blocks: [{ type: 'howTo' }, { type: 'button', text: '始める' }] },
    ui: { sound },
  };
}
const NO_SOUND =
  'ui.sound: 音のボタンは、動画か声のある部品か、押したときの音（features.tapSound）か、環境音（features.ambientSound）があるときだけ出せます';

describe('押したときの音の設定（image-tracking-tap-sound.md の R1・R6・R9）', () => {
  it('360 度と同じ種類だけを受け付ける', () => {
    for (const tapSound of [undefined, ...TAP_SOUNDS]) {
      const config = make(tapSound);
      expect(parseImageTrackingConfig(config)).toEqual({ ok: true, config });
    }
    const piano = { ...make(), features: { ...make().features, tapSound: 'piano' } };
    expect(parseImageTrackingConfig(piano)).toMatchObject({
      ok: false,
      errors: [expect.stringMatching(/^features\.tapSound: /)],
    });
  });

  it('押したときの音だけでも音のボタンを出せる。どの音も無ければ断る', () => {
    expect(parseImageTrackingConfig(make('bell', 'bottom')).ok).toBe(true);
    for (const config of [make(undefined, 'top'), make('none', 'top')]) {
      expect(parseImageTrackingConfig(config)).toEqual({ ok: false, errors: [NO_SOUND] });
    }
  });

  it('省いた値は、引き継いだ後の値で音のボタンを確かめる', () => {
    const previous = make('bell').features;
    expect(parseImageTrackingConfig(make(undefined, 'bottom'), previous).ok).toBe(true);
    expect(parseImageTrackingConfig(make('none', 'bottom'), previous).ok).toBe(false);
  });

  it('省いた書き出しでは前の値を残し、消し方を伝える', () => {
    expect(keepPartFeatures(make('bell').features, make().features)).toEqual({
      features: make('bell').features,
      notice:
        'features.tapSound（bell）は書かれていなかったので、前の値を残しました。押したときの音を消すときは features.tapSound に "none" を書いてください。',
    });
  });

  it('書いた値はそのまま使い、前が無い・なしなら伝えない', () => {
    for (const next of ['none', 'koto'] as const) {
      const { features } = make(next);
      expect(keepPartFeatures(make('bell').features, features)).toEqual({ features, notice: '' });
    }
    for (const previous of [null, make().features, make('none').features]) {
      const { features } = make();
      expect(keepPartFeatures(previous, features)).toEqual({ features, notice: '' });
    }
  });

  it('次に頼めることは、まだ無いときだけ出す（R10）', () => {
    const labels = (config: ImageTrackingConfig) => nextRequests(config).map((r) => r.label);
    expect(labels(make())).toContain('押すと音が鳴るようにする');
    expect(labels(make('none'))).toContain('押すと音が鳴るようにする');
    expect(labels(make('drum'))).not.toContain('押すと音が鳴るようにする');
  });
});

describe('編集画面（R8）', () => {
  it('「なし」にしてほかに音が無ければ、音のボタンも出さない', () => {
    expect(setPartSound(make('bell', 'bottom'), { tapSound: 'none' })).toEqual(
      make('none', 'none'),
    );
    expect(setPartSound(make('bell', 'bottom'), { tapSound: 'koto' })).toEqual(
      make('koto', 'bottom'),
    );
    const video = { ...itConfig, ui: { sound: 'top' } } as const;
    expect(setPartSound(video, { tapSound: 'none' }).ui.sound).toBe('top');
  });

  it('動画を消しても、押したときの音があれば音のボタンを残す', () => {
    const config: ImageTrackingConfig = {
      ...itConfig,
      features: { ...itConfig.features, tapSound: 'bell' },
      ui: { sound: 'top' },
    };
    expect(removePart(config, 0).ui.sound).toBe('top');
  });
});

describe('使い方（R7）', () => {
  it('音が鳴ることを書き、音のボタンがあれば消し方も書く', () => {
    expect(renderImageTrackingPage(make())).not.toContain('音が鳴ります');
    expect(renderImageTrackingPage(make('bell'))).toContain('画面を押すと音が鳴ります。');
    expect(renderImageTrackingPage(make('bell', 'top'))).toContain(
      '画面を押すと音が鳴ります（「音あり」を押すと消せます）。',
    );
    // 欄の見出しは、中身に合わせる（360 度のパソコンでの操作・拡大は、画像トラッキングには無い）
    expect(renderImageTrackingPage(make('bell'))).toContain('<summary><span>音について</span>');
    expect(renderImageTrackingPage(make('bell'))).not.toContain('パソコンでの操作');
  });
});

describe('押したときの音を鳴らす（R2〜R4・R6・R12）', () => {
  let starts: { rate: number }[];
  let volume: number;
  let contexts: number;

  beforeEach(() => {
    starts = [];
    volume = Number.NaN;
    contexts = 0;
    const param = () => ({ value: 0, setTargetAtTime: vi.fn() });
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
        createBuffer = () => ({ duration: 1, copyToChannel: vi.fn() });
        createBufferSource = () => {
          const playbackRate = { value: 1 };
          return {
            playbackRate,
            connect: vi.fn(),
            stop: vi.fn(),
            start: () => starts.push({ rate: playbackRate.value }),
          };
        };
        createGain = () => {
          const connect = (to: unknown) => {
            // 音の出口（destination）につないだものが、全体の大きさ
            if (to === this.destination) {
              Object.defineProperty(gain.gain, 'value', {
                set: (v: number) => {
                  volume = v;
                },
              });
            }
          };
          const gain = { gain: param(), connect };
          return gain;
        };
      },
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  const playing = { paused: false, muted: false };

  it('押すたびに高さを変えて鳴らし、6 回目で始めの高さに戻る', () => {
    const press = createPressSound({ sound: 'koto', media: [], isOn: () => true });
    for (let i = 0; i < 6; i++) press.ring();
    expect(starts.map(({ rate }) => rate)).toEqual(
      [0, 1, 2, 3, 4, 0].map((i) => tapSoundPitch('koto', i)),
    );
    expect(contexts).toBe(1);
  });

  it('先に準備しておくと、鳴らすときに作り直さない。音の無い作品では準備しない（part-scratch.md の R4）', () => {
    createPressSound({ sound: 'none', media: [], isOn: () => true }).prepare();
    expect(contexts).toBe(0);
    const press = createPressSound({ sound: 'bell', media: [], isOn: () => true });
    press.prepare();
    expect([contexts, starts.length]).toEqual([1, 0]);
    press.ring();
    expect(contexts).toBe(1);
    expect(starts.length).toBeGreaterThan(0);
  });

  it('動画・声が聞こえている間は、約 1/3 の大きさにする', () => {
    const media: { paused: boolean; muted: boolean }[] = [];
    const press = createPressSound({ sound: 'bell', media, isOn: () => true });
    press.ring();
    const loud = volume;
    media.push(playing);
    press.ring();
    expect(volume / loud).toBeCloseTo(1 / 3, 5);
    for (const quiet of [
      { ...playing, paused: true },
      { ...playing, muted: true },
    ]) {
      media.splice(0, 1, quiet);
      press.ring();
      expect(volume).toBe(loud);
    }
  });

  it('「音なし」の間は聞こえず、鳴っている途中でも消える', () => {
    let on = true;
    const press = createPressSound({ sound: 'bell', media: [], isOn: () => on });
    press.update();
    press.ring();
    expect(volume).toBeGreaterThan(0);
    on = false;
    press.update();
    expect(volume).toBe(0);
    press.ring();
    expect(volume).toBe(0);
    on = true;
    press.update();
    expect(volume).toBeGreaterThan(0);
  });

  it('選んでいなければ、音の準備もしない', () => {
    const press = createPressSound({ sound: 'none', media: [], isOn: () => true });
    press.ring();
    press.update();
    expect(contexts).toBe(0);
  });

  it('音を使えないブラウザでは、押すたびに試し直さず、誤りも出さない', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('AudioContext', undefined);
    const press = createPressSound({ sound: 'bell', media: [], isOn: () => true });
    press.ring();
    press.ring();
    press.update();
    expect(starts).toEqual([]);
    expect(console.warn).toHaveBeenCalledTimes(1);
  });

  it('鳴らすところで失敗しても、押した動きを止めない', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const failure = new Error('failed');
    const press = createPressSound({ sound: 'bell', media: [], isOn: () => true });
    press.ring();
    vi.spyOn(starts, 'push').mockImplementation(() => {
      throw failure;
    });
    press.ring();
    expect(console.warn).toHaveBeenCalledWith(failure);
  });
});
