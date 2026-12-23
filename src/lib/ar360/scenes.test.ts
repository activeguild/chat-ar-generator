// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { imageInfo } from '../images/imageInfo';
import {
  nearestScene,
  panoramaFile,
  panoramaPreviewFile,
  SCENE_IDS,
  SCENES,
  sceneFile,
  sceneGuide,
  sceneName,
  scenePreviewFile,
  upgradeBackground,
  uploadPreviewFile,
} from './scenes';

const filesIn = (dir: string) => readdirSync(join(process.cwd(), dir)).sort();
const expected = SCENE_IDS.map((id) => `${id}.jpg`).sort();

describe('景色の一覧', () => {
  it('一覧と、書き出す画像・編集画面の見本が過不足なくそろっている', () => {
    const previews = SCENE_IDS.map((id) => `${id}-preview.jpg`);
    expect(filesIn('assets/scenes')).toEqual([...expected, ...previews].sort());
    expect(filesIn('public/scenes')).toEqual(expected);
  });

  it('id と名前は重ならない', () => {
    expect(new Set(SCENE_IDS).size).toBe(SCENE_IDS.length);
    expect(new Set(SCENES.map((s) => s.name)).size).toBe(SCENES.length);
  });

  it.each(SCENE_IDS)('%s の画像は横:縦が 2:1 で、6144×3072 画素・5 MB 以下', (id) => {
    const data = readFileSync(join(process.cwd(), 'assets/scenes', `${id}.jpg`));
    expect(imageInfo(data)).toEqual({ type: 'jpeg', width: 6144, height: 3072 });
    expect(data.length).toBeLessThanOrEqual(5 * 1024 * 1024);
  });

  it.each(SCENE_IDS)(
    '%s の粗い景色は 640×320 画素・60 KB 以下（scene-fast-preview.md の R1）',
    (id) => {
      const data = readFileSync(join(process.cwd(), 'assets/scenes', `${id}-preview.jpg`));
      expect(imageInfo(data)).toEqual({ type: 'jpeg', width: 640, height: 320 });
      expect(data.length).toBeLessThanOrEqual(60 * 1024);
    },
  );

  it('Claude に渡す説明に、全部の景色の id・名前・見えるもの・使いみちを 1 行ずつ書く', () => {
    const lines = sceneGuide().split('\n');
    expect(lines).toHaveLength(SCENES.length);
    SCENES.forEach((scene, i) => {
      expect(lines[i]).toBe(
        `- ${scene.id}（${scene.name}）: ${scene.view}。向く体験: ${scene.use}`,
      );
    });
  });

  it('名前と、書き出したページでの画像の名前を引ける', () => {
    expect(sceneName('sakura-day')).toBe('桜並木');
    expect(sceneFile('sakura-day')).toBe('scene-sakura-day.jpg');
    expect(panoramaFile({ type: 'scene', scene: 'beach-day' })).toBe('scene-beach-day.jpg');
    expect(panoramaFile({ type: 'image', file: 'image-2.png' })).toBe('image-2.png');
    expect(scenePreviewFile('sakura-day')).toBe('scene-sakura-day-preview.jpg');
    expect(panoramaPreviewFile({ type: 'scene', scene: 'beach-day' })).toBe(
      'scene-beach-day-preview.jpg',
    );
  });

  it('アップロードした画像の粗い画像は、一緒に保存したときだけある（scene-fast-preview.md の R9・R10）', () => {
    const size = { width: 4096, height: 2048, bytes: 400_000 };
    const uploads = [
      { file: 'image-1.jpg', ...size },
      { file: 'image-2.png', ...size, preview: true as const },
    ];
    expect(uploadPreviewFile('image-12.png')).toBe('image-12-preview.jpg');
    expect(panoramaPreviewFile({ type: 'image', file: 'image-2.png' }, uploads)).toBe(
      'image-2-preview.jpg',
    );
    expect(panoramaPreviewFile({ type: 'image', file: 'image-1.jpg' }, uploads)).toBeUndefined();
    expect(panoramaPreviewFile({ type: 'image', file: 'image-3.jpg' }, uploads)).toBeUndefined();
    expect(panoramaPreviewFile({ type: 'image', file: 'image-2.png' })).toBeUndefined();
  });
});

describe('色で描く背景からの置き換え（scene-background.md の R5）', () => {
  const night = { top: '#0B1026', middle: '#1B2A4A', horizon: '#3A506B' };
  const day = { top: '#1F74D1', middle: '#6DB5F0', horizon: '#DDF1FB' };
  const procedural = (rest: object) => ({ type: 'procedural', ground: '#0E1320', ...rest });
  const city = { type: 'city', color: '#1B2340', windowColor: '#FFD98A' };
  const sea = { type: 'sea', color: '#17608F', waveColor: '#CFEFFA' };

  it.each([
    ['夜の街並み', { sky: night, skyline: city }, 'city-night'],
    ['夜の海と街並み', { sky: night, skyline: city, water: sea }, 'harbor-night'],
    ['昼の海と街並み', { sky: day, skyline: city, water: sea }, 'beach-day'],
    ['昼の海', { sky: day, water: sea }, 'beach-day'],
    ['夜の海', { sky: night, water: sea }, 'harbor-night'],
    ['夜空', { sky: night }, 'starry-sky'],
    [
      '街並みなし・海なしの夜空',
      { sky: night, skyline: { type: 'none' }, water: { type: 'none' } },
      'starry-sky',
    ],
    ['昼の雪原', { sky: day, ground: '#EEF4F8' }, 'snow-forest-dusk'],
    ['夜の雪原', { sky: night, ground: '#EEF4F8' }, 'snow-forest-dusk'],
    ['昼の街並み', { sky: day, skyline: city }, 'city-plaza-day'],
    ['昼の空', { sky: day, ground: '#8CBF6E' }, 'meadow-day'],
    ['空の明るさ 99', { sky: { middle: '#636363' } }, 'starry-sky'],
    ['空の明るさ 100', { sky: { middle: '#646464' } }, 'meadow-day'],
    ['地面の明るさ 220', { sky: day, ground: '#DCDCDC' }, 'meadow-day'],
    ['地面の明るさ 221', { sky: day, ground: '#DDDDDD' }, 'snow-forest-dusk'],
    ['空の色が無い', {}, 'meadow-day'],
    ['地面の色も無い', { ground: undefined }, 'meadow-day'],
    ['空の色が読めない', { sky: { middle: 12 } }, 'meadow-day'],
  ])('%s', (_name, rest, scene) => {
    expect(nearestScene(procedural(rest))).toBe(scene);
  });

  it('設定の背景だけを置き換え、ほかの項目はそのまま残す', () => {
    const config = { title: 'x', background: procedural({ sky: night }), objects: [1] };
    expect(upgradeBackground(config)).toEqual({
      title: 'x',
      background: { type: 'scene', scene: 'starry-sky' },
      objects: [1],
    });
  });

  it.each([
    ['景色', { background: { type: 'scene', scene: 'beach-day' } }],
    ['画像', { background: { type: 'image', file: 'image-1.jpg' } }],
    ['背景なし', { title: 'x' }],
    ['背景が null', { background: null }],
    ['null', null],
    ['文字', 'x'],
  ])('%s の設定は変えない', (_name, config) => {
    expect(upgradeBackground(config)).toBe(config);
  });
});
