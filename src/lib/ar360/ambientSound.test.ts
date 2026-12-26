import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import {
  AMBIENT_SOUNDS,
  type Ar360Config,
  keepOmitted,
  keptNotice,
  parseAr360Config,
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

describe('環境音の設定（ar360-ambient-sound.md の R1・R4・R9）', () => {
  it('決めた種類だけを受け付ける', () => {
    expect(AMBIENT_SOUNDS).toEqual([
      'none',
      'waves',
      'rain',
      'wind',
      'birds',
      'insects',
      'underwater',
      'stream',
      'fire',
      'cicadas',
      'windchime',
      'musicbox',
      'matsuri',
      'sleigh',
    ]);
    for (const ambientSound of AMBIENT_SOUNDS) {
      const config = make({ ambientSound });
      expect(parseAr360Config(config)).toEqual({ ok: true, config });
    }
    const crowd = { ...make(), features: { ...make().features, ambientSound: 'music' } };
    const result = parseAr360Config(crowd);
    expect(result.ok).toBe(false);
    expect(result).toMatchObject({ errors: [expect.stringMatching(/^features\.ambientSound: /)] });
  });

  it('環境音だけでも音のボタンを出せる。どの音も無ければ断る', () => {
    expect(parseAr360Config(make({ ambientSound: 'rain' }, 'bottom')).ok).toBe(true);
    for (const features of [{}, { ambientSound: 'none' } as const]) {
      expect(parseAr360Config(make(features, 'top'))).toEqual({
        ok: false,
        errors: [
          'ui.sound: 音のボタンは立体音響・花火・環境音・押したときの音・クリアの音のどれかを ON にしたときだけ出せます',
        ],
      });
    }
  });

  it('省いた環境音は、引き継いだ後の値で音のボタンを確かめる', () => {
    const previous = make({ ambientSound: 'rain' });
    expect(parseAr360Config(make({}, 'bottom'), previous).ok).toBe(true);
    expect(parseAr360Config(make({ ambientSound: 'none' }, 'bottom'), previous).ok).toBe(false);
    expect(parseAr360Config(make({}, 'bottom'), make()).ok).toBe(false);
  });

  it('省いた書き出しでは前の値を残し、消し方を伝える', () => {
    const rain = make({ ambientSound: 'rain' });
    expect(keepOmitted(rain, make())).toEqual(rain);
    expect(keptNotice(rain, make())).toBe(
      'features.ambientSound（rain）は書かれていなかったので、前の値を残しました。環境音を消すときは features.ambientSound に "none" を書いてください。',
    );
  });

  it('書いた値はそのまま使い、前が無い・なしなら伝えない', () => {
    const rain = make({ ambientSound: 'rain' });
    const none = make({ ambientSound: 'none' });
    expect(keepOmitted(rain, none)).toEqual(none);
    expect(keptNotice(rain, none)).toBe('');
    expect(keepOmitted(none, make())).toEqual(none);
    expect(keptNotice(none, make())).toBe('');
    expect(keepOmitted(make(), make())).toEqual(make());
    expect(keptNotice(make(), make())).toBe('');
  });

  it('「設定に無い」と「なし」は、変えていない扱いにする', () => {
    expect(sameConfig(make(), make({ ambientSound: 'none' }))).toBe(true);
    expect(sameConfig(make(), make({ ambientSound: 'waves' }))).toBe(false);
  });
});

describe('環境音のあるページ（R7）', () => {
  it('操作説明に音が流れることを書き、音のボタンがあれば消し方も書く', () => {
    const text = (config: Ar360Config) =>
      new DOMParser()
        .parseFromString(renderAr360Page(config), 'text/html')
        .querySelector('#start .lp-how')?.textContent;
    expect(text(make({ ambientSound: 'rain' }, 'top'))).toContain(
      '景色の音が流れます（「音あり」を押すと消せます）。',
    );
    expect(text(make({ ambientSound: 'rain' }))).toContain('景色の音が流れます。');
    // ambient-music.md の R5
    for (const ambientSound of ['musicbox', 'matsuri', 'sleigh'] as const) {
      const music = text(make({ ambientSound }, 'top'));
      expect(music).toContain('曲が流れます（「音あり」を押すと消せます）。');
      expect(music).not.toContain('景色の音');
      expect(text(make({ ambientSound }))).toContain('曲が流れます。');
    }
    for (const off of [make(), make({ ambientSound: 'none' })]) {
      expect(text(off)).not.toContain('景色の音');
    }
  });
});
