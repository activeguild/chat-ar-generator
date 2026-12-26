import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SEASONS } from '../ar360/seasons';
import { sampleSeason, seasonGuide, seasonSampleImage, seasonSettings } from './seasonSamples';

describe('季節・行事の見本（season-choice-samples.md の R1）', () => {
  it('360 度と画像トラッキングのすべてのセットに、前置きの付いた値がある', () => {
    expect(SEASONS).toHaveLength(10);
    for (const season of SEASONS) {
      expect(sampleSeason(`season-${season.id}`)).toEqual({ season, parts: false });
      expect(sampleSeason(`partseason-${season.id}`)).toEqual({ season, parts: true });
    }
  });

  it('前置きの無い値・無いセット・前置きだけの値には、見本を付けない', () => {
    const values = ['christmas', 'snow', 'season-moon', 'partseason-moon', 'season-', 'any', ''];
    for (const value of [...values, 'partseason-', 'look-christmas', 'xseason-snow']) {
      expect(sampleSeason(value)).toBeUndefined();
    }
  });

  it('360 度は景色の絵、画像トラッキングは周囲の演出の絵', () => {
    const image = (value: string) => {
      const sample = sampleSeason(value);
      return sample && seasonSampleImage(sample);
    };
    expect(image('season-christmas')).toBe('/scenes/christmas-room.jpg');
    expect(image('partseason-christmas')).toBe('/ambients/stars.jpg');
    for (const { id } of SEASONS) {
      expect(existsSync(`public${image(`season-${id}`)}`)).toBe(true);
      expect(existsSync(`public${image(`partseason-${id}`)}`)).toBe(true);
    }
  });
});

describe('Claude に渡すセットの値（season-choice-samples.md の R4・R6）', () => {
  const halloween = sampleSeason('season-halloween')?.season;

  it('360 度は 5 つ、画像トラッキングは景色と写真の枠を除いた 3 つを、設定の項目の名前で書く', () => {
    const ambient = { type: 'sparkle', colors: ['#FF9A3C', '#C08BFF'], amount: 'normal' };
    const colors = ['#FF7A1A', '#9B5DE5', '#B6FF3B', '#FFF1E0'];
    expect(halloween && seasonSettings({ season: halloween, parts: false })).toEqual({
      background: { type: 'scene', scene: 'halloween-garden' },
      'features.ambient': ambient,
      'features.ambientSound': 'wind',
      'objects[].color': colors,
      'ui.photoFrame': 'halloween',
    });
    expect(halloween && seasonSettings({ season: halloween, parts: true })).toEqual({
      'features.ambient': ambient,
      'features.ambientSound': 'wind',
      'parts[].color・features.tap.colors': colors,
    });
  });

  it('指示に載せる一覧は、1 年の順に 1 行ずつ', () => {
    const lines = seasonGuide().split('\n');
    expect(lines).toHaveLength(10);
    expect(lines[0]).toBe(
      '- newYear（お正月）: {"background":{"type":"scene","scene":"new-year-shrine"},"features.ambient":{"type":"confetti","colors":["#D7263D","#F2C14E","#FFFFFF"],"amount":"normal"},"features.ambientSound":"birds","objects[].color":["#F2C14E","#FFFFFF","#D7263D","#2F7D4F"],"ui.photoFrame":"seigaiha"}',
    );
    expect(lines[9]).toContain('- snow（雪）: ');
  });
});
