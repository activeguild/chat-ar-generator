// @vitest-environment node
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dynamic, GET } from './route';

const get = (file: string) =>
  GET(new Request(`http://localhost:3000/editor/${file}`), {
    params: Promise.resolve({ file }),
  });
let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'editor-route-'));
  const build = join(root, 'node_modules', 'three', 'build');
  const controls = join(root, 'node_modules', 'three', 'examples', 'jsm', 'controls');
  await mkdir(join(root, 'runtime'), { recursive: true });
  await mkdir(build, { recursive: true });
  await mkdir(controls, { recursive: true });
  await writeFile(join(root, 'runtime', 'scene-editor.js'), '// editor');
  await writeFile(join(root, 'runtime', 'ar360.js'), '// runtime');
  await writeFile(join(root, 'runtime', 'ar360.css'), '/* css */');
  await writeFile(join(root, 'runtime', 'ambient.js'), '// ambient');
  await writeFile(join(root, 'runtime', 'shapes.js'), '// shapes');
  await writeFile(join(root, 'runtime', 'come-back.js'), '// come-back');
  await writeFile(join(root, 'runtime', 'context-lost.js'), '// context-lost');
  await writeFile(join(root, 'runtime', 'find-hint.js'), '// find-hint');
  await writeFile(join(root, 'runtime', 'firework-shapes.js'), '// firework-shapes');
  await writeFile(join(root, 'runtime', 'found-list.js'), '// found-list');
  await writeFile(join(root, 'runtime', 'start-trouble.js'), '// start-trouble');
  await writeFile(join(root, 'runtime', 'start-wait.js'), '// start-wait');
  await writeFile(join(root, 'runtime', 'wake-lock.js'), '// wake-lock');
  await writeFile(join(root, 'runtime', 'aim-guide.js'), '// aim guide');
  await writeFile(join(root, 'runtime', 'lp-editor.js'), '// lp editor');
  await writeFile(join(root, 'runtime', 'lp-compare.js'), '// lp compare');
  await writeFile(join(root, 'runtime', 'lp-countdown.js'), '// lp countdown');
  await writeFile(join(root, 'runtime', 'lp-scenery.js'), '// lp scenery');
  await writeFile(join(root, 'runtime', 'lp-scroll-in.js'), '// lp scroll in');
  await writeFile(join(root, 'runtime', 'lp-share.js'), '// lp share');
  await writeFile(join(root, 'runtime', 'share-url.js'), '// share url');
  await writeFile(join(root, 'runtime', 'lp-start-button.js'), '// lp start button');
  await writeFile(join(root, 'runtime', 'spark-points.js'), '// spark points');
  await writeFile(join(root, 'runtime', 'tap-burst.js'), '// tap burst');
  await writeFile(join(root, 'runtime', 'press-sound.js'), '// press sound');
  await writeFile(join(root, 'runtime', 'scene-sound.js'), '// scene sound');
  await writeFile(join(root, 'runtime', 'found-light.js'), '// found light');
  await writeFile(join(root, 'runtime', 'hand-fingers.js'), '// hand fingers');
  await writeFile(join(root, 'runtime', 'tap-sound.js'), '// tap sound');
  await writeFile(join(root, 'runtime', 'clear-sound.js'), '// clear sound');
  await writeFile(join(root, 'runtime', 'photo-timer.js'), '// photo timer');
  await writeFile(join(root, 'runtime', 'photo-frame.js'), '// photo frame');
  await writeFile(join(root, 'runtime', 'photo-paper.js'), '// photo paper');
  await writeFile(join(root, 'runtime', 'photo-qr.js'), '// photo qr');
  await writeFile(join(root, 'runtime', 'photo-qr-load.js'), '// photo qr load');
  await writeFile(join(root, 'runtime', 'pick-up.js'), '// pick up');
  await writeFile(join(root, 'runtime', 'scenery-tour.js'), '// scenery tour');
  await writeFile(join(root, 'runtime', 'scratch.js'), '// scratch');
  await writeFile(join(root, 'runtime', 'ambient-sound.js'), '// ambient sound');
  await writeFile(join(root, 'runtime', 'auto-look.js'), '// auto look');
  await writeFile(join(root, 'runtime', 'link-line.js'), '// link line');
  await writeFile(join(root, 'runtime', 'frame-pace.js'), '// frame pace');
  await writeFile(join(root, 'runtime', 'look-hint.js'), '// look hint');
  await writeFile(join(root, 'runtime', 'image-tracking.js'), '// image tracking');
  await writeFile(join(root, 'runtime', 'image-tracking-editor.js'), '// parts editor');
  await writeFile(join(root, 'runtime', 'image-tracking.css'), '/* it css */');
  await writeFile(join(build, 'three.module.js'), '// three');
  await writeFile(join(build, 'three.core.js'), '// core');
  await writeFile(join(controls, 'OrbitControls.js'), '// orbit');
  await writeFile(join(controls, 'TransformControls.js'), '// transform');
  vi.spyOn(process, 'cwd').mockReturnValue(root);
});
afterEach(() => rm(root, { recursive: true, force: true }));

describe('GET /editor/<ファイル>', () => {
  it('開発中に書き換わるので毎回応答を作る', () => {
    expect(dynamic).toBe('force-dynamic');
  });

  it('3D の編集画面のスクリプトと three.js・操作の部品を返す', async () => {
    for (const [file, body] of [
      ['scene-editor.js', '// editor'],
      ['ar360.js', '// runtime'],
      ['ambient.js', '// ambient'],
      ['shapes.js', '// shapes'],
      ['come-back.js', '// come-back'],
      ['context-lost.js', '// context-lost'],
      ['find-hint.js', '// find-hint'],
      ['firework-shapes.js', '// firework-shapes'],
      ['found-list.js', '// found-list'],
      ['start-trouble.js', '// start-trouble'],
      ['start-wait.js', '// start-wait'],
      ['wake-lock.js', '// wake-lock'],
      ['aim-guide.js', '// aim guide'],
      ['lp-editor.js', '// lp editor'],
      ['lp-compare.js', '// lp compare'],
      ['lp-countdown.js', '// lp countdown'],
      ['lp-scenery.js', '// lp scenery'],
      ['lp-scroll-in.js', '// lp scroll in'],
      ['lp-share.js', '// lp share'],
      ['share-url.js', '// share url'],
      ['lp-start-button.js', '// lp start button'],
      ['spark-points.js', '// spark points'],
      ['tap-burst.js', '// tap burst'],
      ['press-sound.js', '// press sound'],
      ['scene-sound.js', '// scene sound'],
      ['found-light.js', '// found light'],
      ['hand-fingers.js', '// hand fingers'],
      ['tap-sound.js', '// tap sound'],
      ['clear-sound.js', '// clear sound'],
      ['photo-timer.js', '// photo timer'],
      ['photo-frame.js', '// photo frame'],
      ['photo-paper.js', '// photo paper'],
      ['photo-qr.js', '// photo qr'],
      ['photo-qr-load.js', '// photo qr load'],
      ['pick-up.js', '// pick up'],
      ['scenery-tour.js', '// scenery tour'],
      ['scratch.js', '// scratch'],
      ['ambient-sound.js', '// ambient sound'],
      ['auto-look.js', '// auto look'],
      ['link-line.js', '// link line'],
      ['frame-pace.js', '// frame pace'],
      ['look-hint.js', '// look hint'],
      ['image-tracking.js', '// image tracking'],
      ['image-tracking-editor.js', '// parts editor'],
      ['three.module.js', '// three'],
      ['three.core.js', '// core'],
      ['OrbitControls.js', '// orbit'],
      ['TransformControls.js', '// transform'],
    ]) {
      const response = await get(file as string);
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(await response.text()).toBe(body);
    }
  });

  it('画像トラッキングのプレビューが読む CSS も返す', async () => {
    const response = await get('image-tracking.css');
    expect(response.headers.get('content-type')).toBe('text/css; charset=utf-8');
    expect(await response.text()).toBe('/* it css */');
  });

  it('編集画面のプレビューが読む、いまのランタイムの CSS を返す', async () => {
    const response = await get('ar360.css');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/css; charset=utf-8');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.text()).toBe('/* css */');
  });

  it('決まったファイル以外は 404', async () => {
    for (const file of [
      'index.html',
      'ar360',
      '..%2Fpackage.json',
      'three.module',
      'constructor',
    ]) {
      const response = await get(file);
      expect(response.status).toBe(404);
      expect(response.headers.get('content-type')).toBe('text/plain; charset=utf-8');
      expect(await response.text()).toBe('Not Found');
    }
  });

  it('読み込みの失敗は投げる', async () => {
    await rm(join(root, 'runtime', 'scene-editor.js'));
    await expect(get('scene-editor.js')).rejects.toThrow(/ENOENT/);
  });
});
