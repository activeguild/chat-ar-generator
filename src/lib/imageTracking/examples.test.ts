import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALL_EXAMPLE_IDS, isImageExample } from '../ar/examples';
import { EXAMPLE_IDS, EXAMPLES } from '../ar360/examples';
import { textProblem } from '../ar360/readability';
import { imageInfo } from '../images/imageInfo';
import { isPlaceholder } from '../publish/pageTexts';
import { parseImageTrackingConfig } from './config';
import { exampleTargetFile, IMAGE_EXAMPLE_IDS, IMAGE_EXAMPLES, imageExample } from './examples';
import { LOW_DETAIL_FEATURES, makeTarget } from './target';

const read = (...path: string[]) => readFileSync(join(process.cwd(), ...path));

describe('IMAGE_EXAMPLES', () => {
  it('仕様の順に 3 つの例があり、360 度の例とも id と名前が重ならない', () => {
    expect(IMAGE_EXAMPLES.map((e) => [e.id, e.config.title, e.use])).toEqual([
      ['festivalPoster', '花火の上がるポスター', 'お祭り・イベントの告知'],
      ['cakeMenu', 'ケーキが飛び出すメニュー', 'お店のメニュー・商品の紹介'],
      ['seaCard', '魚が泳ぎ出すカード', '図鑑・観光・子ども向けの体験'],
    ]);
    expect(IMAGE_EXAMPLES.map((e) => e.id)).toEqual([...IMAGE_EXAMPLE_IDS]);
    expect(ALL_EXAMPLE_IDS).toEqual([...EXAMPLE_IDS, ...IMAGE_EXAMPLE_IDS]);
    expect(new Set(ALL_EXAMPLE_IDS).size).toBe(9);
    const titles = [...EXAMPLES, ...IMAGE_EXAMPLES].map((e) => e.config.title);
    expect(new Set(titles).size).toBe(9);
  });

  it.each(IMAGE_EXAMPLES)(
    '$id は Claude の書き出しと同じ検証を通り、素材は見本の 1 枚だけ',
    ({ config }) => {
      expect(parseImageTrackingConfig(config)).toEqual({ ok: true, config });
      expect(config.target).toEqual({ file: 'image-1.jpg', showOnPc: true });
      expect(JSON.stringify(config).match(/"(?:file|files|voice|url|photo)"/g)).toEqual(['"file"']);
      expect(textProblem(config.lp)).toBeNull();
      expect(isPlaceholder(JSON.stringify(config))).toBe(false);
    },
  );

  it('環境音は、合うかを聞く前に鳴らさない。説明は、直さずに公開してもお客さんへの文として読める', () => {
    for (const { config } of IMAGE_EXAMPLES) {
      expect(config.features.ambientSound).toBeUndefined();
      expect(JSON.stringify(config)).not.toMatch(/紹介できます|書けます|押すと出る/);
    }
  });

  it.each(IMAGE_EXAMPLES)(
    '$id の見本の画像は、模様が少ないと言われない 1200×1600 の JPEG',
    ({ id }) => {
      const target = makeTarget(read('assets', 'examples', exampleTargetFile(id)));
      expect(target).toMatchObject({ width: 1200, height: 1600 });
      expect(target?.features).toBeGreaterThanOrEqual(LOW_DETAIL_FEATURES);
    },
  );

  it.each(IMAGE_EXAMPLES)('$id の絵が 640×400 の JPEG で置いてある', ({ id }) => {
    expect(existsSync(join(process.cwd(), 'public', 'examples', `${id}.jpg`))).toBe(true);
    expect(imageInfo(read('public', 'examples', `${id}.jpg`))).toMatchObject({
      type: 'jpeg',
      width: 640,
      height: 400,
    });
  });

  it('id で引ける。画像トラッキングの例かを見分ける', () => {
    expect(imageExample('seaCard').config.title).toBe('魚が泳ぎ出すカード');
    expect(isImageExample('seaCard')).toBe(true);
    expect(isImageExample('aquarium')).toBe(false);
  });
});
