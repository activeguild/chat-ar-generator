import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { imageInfo } from '../images/imageInfo';
import { parseAr360Config } from './config';
import { EXAMPLE_IDS, EXAMPLES, exampleConfig } from './examples';

describe('EXAMPLES', () => {
  it('仕様の順に 6 つの例があり、名前と使いみちに重なりが無い', () => {
    expect(EXAMPLES.map((e) => [e.id, e.config.title, e.use])).toEqual([
      ['starHunt', '夜空の星さがし', 'お店・イベントの回遊'],
      ['openingParty', '開店のお祝い', '開店・周年・セール'],
      ['aquarium', '空飛ぶ水族館', '観光・子ども向けの体験'],
      ['harborFireworks', '港の花火大会', '夏祭り・夜のイベント'],
      ['snowyChristmas', '雪のクリスマス', '冬の店頭・季節の企画'],
      ['ourStory', 'わたしたちの歩み', '会社の紹介・周年・展示'],
    ]);
    expect(EXAMPLES.map((e) => e.id)).toEqual([...EXAMPLE_IDS]);
  });

  it.each(EXAMPLES)('$id は Claude の書き出しと同じ検証を通り、素材を使わない', (example) => {
    expect(parseAr360Config(example.config)).toEqual({ ok: true, config: example.config });
    expect(example.config.arType).toBe('ar360');
    expect(example.config.preset).toBeDefined();
    expect(JSON.stringify(example.config)).not.toContain('"file"');
  });

  it.each(EXAMPLES)('$id の絵が 640×400 の JPEG で置いてある', ({ id }) => {
    const path = join(process.cwd(), 'public', 'examples', `${id}.jpg`);
    expect(existsSync(path)).toBe(true);
    expect(imageInfo(readFileSync(path))).toMatchObject({ type: 'jpeg', width: 640, height: 400 });
  });

  it('仕様の表の景色を背景にする', () => {
    expect(EXAMPLES.map((e) => e.config.background)).toEqual(
      [
        'starry-sky',
        'party-hall',
        'underwater-reef',
        'harbor-night',
        'snow-forest-dusk',
        'museum-hall',
      ].map((scene) => ({ type: 'scene', scene })),
    );
  });

  it('id で設定を引ける', () => {
    expect(exampleConfig('aquarium').title).toBe('空飛ぶ水族館');
    expect(exampleConfig('ourStory').layout).toEqual({ type: 'spiral', distance: 5 });
  });
});
