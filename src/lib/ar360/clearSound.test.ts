import { describe, expect, it, vi } from 'vitest';
import { SOUND_RATE } from '../../../runtime/ambient-sound.js';
import { createClearSound, renderClearSound } from '../../../runtime/clear-sound.js';
import { editConfig } from '../../../test/editConfig';
import { SYSTEM_PROMPT } from '../chat/prompt';
import {
  type Ar360Config,
  CLEAR_SOUNDS,
  keepOmitted,
  keptNotice,
  parseAr360Config,
} from './config';
import { sameConfig } from './editing';
import { renderAr360Page } from './page';

function make(
  features: Partial<Ar360Config['features']> = {},
  sound: Ar360Config['ui']['sound'] = 'none',
): Ar360Config {
  return {
    ...editConfig,
    lp: { ...editConfig.lp, blocks: [{ type: 'howTo' }, { type: 'button', text: '始める' }] },
    features: {
      ...editConfig.features,
      spatialAudio: false,
      fireworks: false,
      findGame: true,
      ...features,
    },
    ui: { ...editConfig.ui, counter: 'none', reticle: false, sound },
  };
}
const SOUNDS = CLEAR_SOUNDS.filter((sound) => sound !== 'none');
const NO_SOUND =
  'ui.sound: 音のボタンは立体音響・花火・環境音・押したときの音・クリアの音のどれかを ON にしたときだけ出せます';

describe('クリアの音の設定（find-game-clear-sound.md の R1・R4・R9）', () => {
  it('決めた種類だけを受け付ける', () => {
    expect(CLEAR_SOUNDS).toEqual(['none', 'fanfare', 'chime', 'taiko']);
    for (const clearSound of CLEAR_SOUNDS) {
      const config = make({ clearSound });
      expect(parseAr360Config(config)).toEqual({ ok: true, config });
    }
    const trumpet = { ...make(), features: { ...make().features, clearSound: 'trumpet' } };
    expect(parseAr360Config(trumpet)).toMatchObject({
      ok: false,
      errors: [expect.stringMatching(/^features\.clearSound: /)],
    });
  });

  it('クリアの音だけでも音のボタンを出せる。鳴らない設定なら断る', () => {
    expect(parseAr360Config(make({ clearSound: 'fanfare' }, 'bottom')).ok).toBe(true);
    for (const features of [
      { clearSound: 'none' },
      { clearSound: 'fanfare', findGame: false },
    ] as const) {
      expect(parseAr360Config(make(features, 'top'))).toEqual({ ok: false, errors: [NO_SOUND] });
    }
  });

  it('省いた値は、引き継いだ後の値で音のボタンを確かめる', () => {
    const previous = make({ clearSound: 'chime' });
    expect(parseAr360Config(make({}, 'bottom'), previous).ok).toBe(true);
    expect(parseAr360Config(make({ clearSound: 'none' }, 'bottom'), previous).ok).toBe(false);
    expect(parseAr360Config(make({ findGame: false }, 'bottom'), previous).ok).toBe(false);
  });

  it('省いた書き出しでは前の値を残し、消し方を伝える', () => {
    const fanfare = make({ clearSound: 'fanfare' });
    expect(keepOmitted(fanfare, make())).toEqual(fanfare);
    expect(keptNotice(fanfare, make())).toBe(
      'features.clearSound（fanfare）は書かれていなかったので、前の値を残しました。クリアの音を消すときは features.clearSound に "none" を書いてください。',
    );
  });

  it('書いた値はそのまま使う。前がなし・見つけるゲームを OFF にした書き出しでは残さず、伝えない', () => {
    const fanfare = make({ clearSound: 'fanfare' });
    const none = make({ clearSound: 'none' });
    const off = make({ findGame: false });
    expect(keepOmitted(fanfare, none)).toEqual(none);
    expect(keptNotice(fanfare, none)).toBe('');
    expect(keepOmitted(none, make())).toEqual(none);
    expect(keptNotice(none, make())).toBe('');
    expect(keepOmitted(fanfare, off)).toEqual(off);
    expect(keptNotice(fanfare, off)).toBe('');
  });

  it('「設定に無い」と「なし」は、変えていない扱いにする（R8）', () => {
    expect(sameConfig(make(), make({ clearSound: 'none' }))).toBe(true);
    expect(sameConfig(make(), make({ clearSound: 'taiko' }))).toBe(false);
  });
});

describe('クリアの音の、Claude への説明（R9）', () => {
  it('合う体験と、選べないことを伝える', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) =>
      l.includes('クリアの音（features.clearSound）'),
    );
    for (const text of [
      'fanfare。宝探し',
      'chime。お祝い',
      'taiko。祭り',
      '1 つ見つけるごとに変えること・音の大きさ・音声ファイル',
    ]) {
      expect(line).toContain(text);
    }
  });
});

describe('クリアの音のあるページ（R7）', () => {
  it('操作説明に音が鳴ることを書き、音のボタンがあれば消し方も書く', () => {
    const text = (config: Ar360Config) =>
      new DOMParser()
        .parseFromString(renderAr360Page(config), 'text/html')
        .querySelector('#start .lp-how')?.textContent;
    expect(text(make({ clearSound: 'taiko' }, 'top'))).toContain(
      '全部見つけると音が鳴ります（「音あり」を押すと消せます）。',
    );
    expect(text(make({ clearSound: 'taiko' }))).toContain('全部見つけると音が鳴ります。');
    for (const off of [
      make(),
      make({ clearSound: 'none' }),
      make({ clearSound: 'taiko', findGame: false }),
    ]) {
      expect(text(off)).not.toContain('音が鳴ります');
    }
  });
});

describe('クリアの音の波形（R2）', () => {
  it.each(SOUNDS)('%s は 3 秒までで、音が割れず、始まりと終わりに切れ目が無い', (sound) => {
    const samples: Float32Array = renderClearSound(sound);
    expect(samples.length).toBeGreaterThan(SOUND_RATE * 2);
    expect(samples.length).toBeLessThanOrEqual(SOUND_RATE * 3);
    const loudest = samples.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
    expect(loudest).toBeGreaterThan(0.59);
    expect(loudest).toBeLessThanOrEqual(0.601);
    expect(Math.abs(samples[0] as number)).toBeLessThan(0.02);
    expect(Math.abs(samples.at(-1) as number)).toBeLessThan(0.002);
    const early = samples.slice(0, SOUND_RATE * 0.1);
    expect(early.reduce((max, v) => Math.max(max, Math.abs(v)), 0)).toBeGreaterThan(0.1);
  });

  it('知らない音は空にする', () => {
    expect(renderClearSound('trumpet')).toHaveLength(0);
  });
});

describe('クリアの音を鳴らす（R2・R3）', () => {
  function fakeAudio() {
    const sources: Record<'connect' | 'start' | 'stop', ReturnType<typeof vi.fn>>[] = [];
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
        const source = { connect: vi.fn(), start: vi.fn(), stop: vi.fn() };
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

  it('待ってから 1 回鳴らし、鳴り終わるまでの秒数を返す', () => {
    const { actx, sources, volumes } = fakeAudio();
    const ear = {};
    const sound = createClearSound(actx, 'fanfare');
    expect(sources).toHaveLength(0);
    expect(sound.play(ear, 0.4)).toBeCloseTo(2.8, 3);
    expect(sources[0]?.start).toHaveBeenCalledExactlyOnceWith(4.4);
    expect(sources[0]?.connect).toHaveBeenCalledExactlyOnceWith(volumes[0]);
    expect(volumes[0]?.connect).toHaveBeenCalledExactlyOnceWith(ear);
    expect(sources[0]?.stop).not.toHaveBeenCalled();
  });

  it('止めると消え、もう一度鳴らせる。鳴らしていなければ何もしない', () => {
    const { actx, sources, volumes } = fakeAudio();
    const sound = createClearSound(actx, 'chime');
    sound.stop();
    expect(sound.play({})).toBeCloseTo(2.8, 3);
    expect(sources[0]?.start).toHaveBeenCalledExactlyOnceWith(4);
    sound.stop();
    sound.stop();
    expect(volumes[0]?.gain.setTargetAtTime).toHaveBeenCalledExactlyOnceWith(0, 4, 0.03);
    // 小さくなり切ってから止める。すぐに止めると、機械のクリック音がする
    expect(sources[0]?.stop).toHaveBeenCalledExactlyOnceWith(4.18);
    sound.play({});
    expect(sources).toHaveLength(2);
    // 鳴っている間にまた鳴らすと、前の音は止める
    sound.play({});
    expect(sources[1]?.stop).toHaveBeenCalledTimes(1);
    expect(actx.createBuffer).toHaveBeenCalledTimes(1);
  });
});
