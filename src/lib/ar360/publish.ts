import { copyFile, mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { addFileVersions } from '../ar/fileVersions';
import { copyThree } from '../ar/oldSafari';
import { writeQrScript } from '../ar/qrScript';
import type { UploadedImage } from '../projects/types';
import { type Ar360Config, clearSceneOf } from './config';
import { imageFiles } from './images';
import { renderAr360Page } from './page';
import { panoramaPreviewFile, sceneFile, scenePreviewFile } from './scenes';

export type PublishInput = {
  config: Ar360Config;
  outputDir: string;
  /** ar360.js / ar360.css / ambient.js / come-back.js / context-lost.js / firework-shapes.js / found-list.js / shapes.js / spark-points.js / wake-lock.js / lp-countdown.js / lp-share.js / lp-start-button.js / open-on-phone.js / tap-burst.js / part-info.js / photo-frame.js / photo-paper.js / photo-qr.js / photo-qr-load.js / photo-timer.js / pick-up.js / ambient-sound.js / frame-pace.js / look-hint.js のあるフォルダ */
  runtimeDir: string;
  /** three.module.js / three.core.js のあるフォルダ（three.module.js が three.core.js を読む） */
  threeDir: string;
  /** 用意した 360 度画像（<景色の id>.jpg と、粗い景色の <景色の id>-preview.jpg）のあるフォルダ */
  scenesDir: string;
  /** アップロードした画像の名前から、保存してある場所を返す */
  assetPath: (file: string) => string;
  /** アップロードした画像（背景の粗い画像があるかを引く） */
  uploads?: UploadedImage[];
};

/**
 * outputDir.tmp に write で書き出してから outputDir と入れ替える。書き出しの途中で失敗したら前のページを残す
 */
export async function replaceFolder(
  outputDir: string,
  write: (staging: string) => Promise<void>,
): Promise<void> {
  const staging = `${outputDir}.tmp`;
  await rm(staging, { recursive: true, force: true });
  await mkdir(staging, { recursive: true });
  try {
    await write(staging);
  } catch (error) {
    await rm(staging, { recursive: true });
    throw error;
  }
  // 置いてあるフォルダをその場で消すと、消している途中のフォルダを配ってしまう（生成ページ・ZIP）。
  // 名前の変更は一度に入れ替わるので、先に退けてから置き、退けた方を後で消す
  const old = `${outputDir}.old`;
  await rm(old, { recursive: true, force: true });
  const moved = await rename(outputDir, old).then(
    () => true,
    (error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error;
      return false;
    },
  );
  try {
    await rename(staging, outputDir);
  } catch (error) {
    // 置けなかったら前のページを戻す（無いままにすると、プレビューもダウンロードも見られなくなる）
    if (moved) await rename(old, outputDir);
    throw error;
  }
  // 新しいページはもう置いてあるので、後片付けに失敗しても書き出しは成功にする（次の書き出しで消す）
  await rm(old, { recursive: true, force: true }).catch((error: unknown) => {
    console.error(error);
  });
}

/** from のフォルダから、同じ名前で to へ写す */
export async function copyFiles(from: string, to: string, names: string[]): Promise<void> {
  for (const name of names) await copyFile(join(from, name), join(to, name));
}

/** 生成ページを outputDir に書き出す。途中で失敗したら前のページを残す */
export async function publishAr360(input: PublishInput): Promise<void> {
  const { config, outputDir, runtimeDir, threeDir, scenesDir, assetPath, uploads } = input;
  await replaceFolder(outputDir, async (staging) => {
    await writeFile(join(staging, 'index.html'), renderAr360Page(config, undefined, uploads));
    await copyFiles(runtimeDir, staging, [
      'ar360.js',
      'ar360.css',
      'ambient.js',
      'come-back.js',
      'context-lost.js',
      'firework-shapes.js',
      'found-list.js',
      'shapes.js',
      'spark-points.js',
      'wake-lock.js',
      'lp-countdown.js',
      'lp-share.js',
      'lp-start-button.js',
      'open-on-phone.js',
      'tap-burst.js',
      'photo-frame.js',
      'photo-paper.js',
      'photo-qr-load.js',
      'photo-qr.js',
      'photo-timer.js',
      'part-info.js',
      'pick-up.js',
      'ambient-sound.js',
      'frame-pace.js',
      'look-hint.js',
    ]);
    await copyThree(threeDir, staging);
    await writeQrScript(staging);
    const { background } = config;
    const scenes = [background.type === 'scene' ? background.scene : null, clearSceneOf(config)];
    for (const scene of scenes) {
      if (scene === null) continue;
      await copyFile(join(scenesDir, `${scene}.jpg`), join(staging, sceneFile(scene)));
      const preview = join(scenesDir, `${scene}-preview.jpg`);
      await copyFile(preview, join(staging, scenePreviewFile(scene)));
    }
    const preview = background.type === 'image' && panoramaPreviewFile(background, uploads);
    if (preview) await copyFile(assetPath(preview), join(staging, preview));
    for (const file of imageFiles(config)) {
      await copyFile(assetPath(file), join(staging, file));
    }
    await addFileVersions(staging, []);
  });
}
