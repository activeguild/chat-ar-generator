import { describe, expect, it } from 'vitest';
import { createFireworks } from '../../../runtime/firework-shapes.js';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import {
  type Ar360Config,
  FIREWORK_COLORS_DESCRIPTION,
  keepOmitted,
  keptNotice,
  parseAr360Config,
} from '../ar360/config';
import { previewConfig, sameConfig } from '../ar360/editing';
import { applyPalette, PALETTES } from '../ar360/palettes';
import { applySeason, SEASONS } from '../ar360/seasons';
import { changeSummary } from '../chat/changes';
import { keepPartFeatures } from '../chat/partFeatures';
import { SYSTEM_PROMPT } from '../chat/prompt';
import { SET_AR_CONFIG, SET_IMAGE_TRACKING_CONFIG, TOOLS } from '../chat/tools';
import {
  type ImageTrackingConfig,
  ImageTrackingConfigSchema,
  parseImageTrackingConfig,
} from '../imageTracking/config';
import { previewImageTracking } from '../imageTracking/editing';

const RED_WHITE = ['#E60012', '#FFFFFF'];

const sky = (fireworkColors?: string[], fireworks = true): Ar360Config => ({
  ...editConfig,
  features: { ...editConfig.features, fireworks, ...(fireworkColors && { fireworkColors }) },
});
const poster = (fireworkColors?: string[], fireworks = true): ImageTrackingConfig => ({
  ...itConfig,
  features: { ...itConfig.features, fireworks, ...(fireworkColors && { fireworkColors }) },
});

/** 決まった乱数 */
const seeded = () => {
  let s = 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
};

describe('花火の色（docs/specs/firework-colors.md）', () => {
  it('R1: 0〜3 色を受け付け、4 色・色でない値は断る', () => {
    for (const colors of [undefined, [], ['#0068B7'], [...RED_WHITE, '#0068B7']]) {
      expect(parseAr360Config(sky(colors))).toEqual({ ok: true, config: sky(colors) });
      expect(parseImageTrackingConfig(poster(colors))).toEqual({
        ok: true,
        config: poster(colors),
      });
    }
    const four = [...RED_WHITE, ...RED_WHITE];
    for (const result of [parseAr360Config(sky(four)), parseImageTrackingConfig(poster(four))]) {
      expect(result).toEqual({
        ok: false,
        errors: [expect.stringMatching(/^features\.fireworkColors: /)],
      });
    }
    for (const result of [
      parseAr360Config(sky(['#E60012', 'red'])),
      parseImageTrackingConfig(poster(['#E60012', 'red'])),
    ]) {
      expect(result).toEqual({
        ok: false,
        errors: [expect.stringMatching(/^features\.fireworkColors\.1: /)],
      });
    }
  });

  it('R2: 選んだ色が、形に関わらず書いた順に 1 発ずつ入れ替わる', () => {
    const fireworks = createFireworks(seeded(), ['#E60012', '#ffffff', '#0068B7']);
    const shots = Array.from({ length: 12 }, () => fireworks.next());
    expect(shots.map((s) => s.color)).toEqual(
      Array.from({ length: 4 }, () => [0xe60012, 0xffffff, 0x0068b7]).flat(),
    );
    expect(shots.filter((s) => ['heart', 'willow'].includes(s.shape))).toHaveLength(4);
  });

  it('R1: 色が無ければ、いままでの色のまま', () => {
    const colors = (chosen?: string[]) => {
      const fireworks = createFireworks(seeded(), chosen);
      return Array.from({ length: 30 }, () => fireworks.next().color);
    };
    expect(colors([])).toEqual(colors());
    expect(new Set(colors([])).size).toBe(7);
  });

  it('R7: 360 度で省いたら前の色が残り、花火が ON のときだけ、残したことと戻し方を返す', () => {
    const previous = sky(RED_WHITE);
    expect(keepOmitted(previous, sky())).toEqual(previous);
    expect(keptNotice(previous, sky())).toBe(
      'features.fireworkColors（#E60012, #FFFFFF）は書かれていなかったので、前の値を残しました。花火の色を 7 色に戻すときは features.fireworkColors に [] を書いてください。',
    );
    expect(keepOmitted(previous, sky(undefined, false))).toEqual(sky(RED_WHITE, false));
    expect(keptNotice(previous, sky(undefined, false))).toBe('');
    // 書いた色・7 色に戻す [] を優先する
    for (const colors of [['#0068B7'], []]) {
      expect(keepOmitted(previous, sky(colors))).toEqual(sky(colors));
      expect(keptNotice(previous, sky(colors))).toBe('');
    }
    // 前が 7 色なら、残しても何も変わらない
    expect(keptNotice(sky([]), sky())).toBe('');
    expect(keptNotice(sky(), sky())).toBe('');
  });

  it('R7: 画像トラッキングでも、省いたら前の色が残る', () => {
    const previous = poster(RED_WHITE).features;
    expect(keepPartFeatures(previous, poster().features)).toEqual({
      features: previous,
      notice:
        'features.fireworkColors（#E60012, #FFFFFF）は書かれていなかったので、前の値を残しました。花火の色を 7 色に戻すときは features.fireworkColors に [] を書いてください。',
    });
    expect(keepPartFeatures(previous, poster(undefined, false).features)).toEqual({
      features: poster(RED_WHITE, false).features,
      notice: '',
    });
    for (const [before, next] of [
      [previous, poster([]).features],
      [previous, poster(['#0068B7']).features],
      [poster([]).features, poster().features],
      [poster().features, poster().features],
      [null, poster().features],
    ] as const) {
      expect(keepPartFeatures(before, next)).toEqual({ features: next, notice: '' });
    }
  });

  it('R8: 色だけの変更は「花火」と伝え、[] と書かれていないことは同じとみなす', () => {
    expect(changeSummary(sky(), sky(RED_WHITE))).toEqual(['花火']);
    expect(changeSummary(poster(RED_WHITE), poster(['#0068B7']))).toEqual(['花火']);
    expect(changeSummary(sky(RED_WHITE), sky(['#e60012', '#ffffff']))).toEqual([]);
    for (const make of [sky, poster]) {
      expect(changeSummary(make(), make([]))).toEqual([]);
      expect(sameConfig(make(), make([]))).toBe(true);
      expect(sameConfig(make(), make(RED_WHITE))).toBe(false);
    }
  });

  it('R6: 打っている途中の色だけを外して見せる', () => {
    expect(previewConfig(sky(['#E60012', '#FF']))).toEqual(sky(['#E60012']));
    expect(previewConfig(sky(['#FF']))).toEqual(sky([]));
    expect(previewImageTracking(poster(['#', '#FFFFFF']))).toEqual(poster(['#FFFFFF']));
    const right = sky(RED_WHITE);
    expect(previewConfig(right)).toBe(right);
  });

  it('R7: Claude に、色の書き方と戻し方が両方の経路で届く', () => {
    for (const name of [SET_AR_CONFIG, SET_IMAGE_TRACKING_CONFIG]) {
      const tool = TOOLS.find((t) => t.name === name);
      const { features } = (tool as (typeof TOOLS)[number]).input_schema.properties as unknown as {
        features: { properties: Record<string, { description: string; maxItems?: number }> };
      };
      expect(features.properties.fireworkColors).toMatchObject({
        type: 'array',
        description: FIREWORK_COLORS_DESCRIPTION,
      });
      expect(features.properties.fireworks?.description).not.toContain('色は選べない');
      expect(features.properties.fireworks?.description).toContain('形は選べない');
    }
    expect(ImageTrackingConfigSchema.shape.features.shape.fireworkColors.description).toBe(
      FIREWORK_COLORS_DESCRIPTION,
    );
    expect(FIREWORK_COLORS_DESCRIPTION).toContain('7 色に戻すときは [] を書く');
    expect(SYSTEM_PROMPT).toMatch(
      /- 花火の色（features\.fireworkColors）: .*会社やチーム・推しの色、紅白.*形・大きさ・数は選べない/,
    );
    expect(SYSTEM_PROMPT).toMatch(
      /- 花火の色（features\.fireworkColors）は、360 度と同じ決まりで 1〜3 色/,
    );
  });

  it('配色・季節・行事を選んでも、花火の色は変わらない（やらないこと）', () => {
    for (const config of [sky(RED_WHITE), poster(RED_WHITE)]) {
      const changed = [
        ...PALETTES.map((palette) => applyPalette(config, palette)),
        ...SEASONS.map((season) => applySeason(config, season)),
      ];
      for (const { features } of changed) expect(features.fireworkColors).toEqual(RED_WHITE);
    }
  });
});
