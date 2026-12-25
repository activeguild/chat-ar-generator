import { copyFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { addFileVersions } from '../ar/fileVersions';
import { copyThree } from '../ar/oldSafari';
import { writeQrScript } from '../ar/qrScript';
import { copyFiles, replaceFolder } from '../ar360/publish';
import { imageTrackingFiles } from './assets';
import type { ImageTrackingConfig } from './config';
import { renderImageTrackingPage } from './page';
import { TARGET_JSON, targetCrop, targetJson } from './target';

export type ImageTrackingPublishInput = {
  config: ImageTrackingConfig;
  /** かざす画像の大きさ（認識用のデータの切り出しを決める） */
  target: { width: number; height: number };
  outputDir: string;
  /** image-tracking.js / image-tracking.css / aim-guide.js / ar360.css（LP の見た目）/ ambient.js / come-back.js / context-lost.js / firework-shapes.js / shapes.js / spark-points.js / start-trouble.js / wake-lock.js / lp-countdown.js / lp-share.js / lp-start-button.js / open-on-phone.js / part-appear.js / part-info.js / pick-up.js のあるフォルダ */
  runtimeDir: string;
  /** three.module.js / three.core.js のあるフォルダ */
  threeDir: string;
  /** エンジンの xr.js / xr-tracking.js とライセンス表記のあるフォルダ（xr.js が同じフォルダの xr-tracking.js を読む） */
  engineDir: string;
  /** アップロード（と、そこから作った認識用・案内用の画像）の名前から、保存してある場所を返す */
  assetPath: (file: string) => string;
};

/** 画像トラッキングの生成ページを outputDir に書き出す。途中で失敗したら前のページを残す */
export async function publishImageTracking(input: ImageTrackingPublishInput): Promise<void> {
  const { config, target, outputDir, runtimeDir, threeDir, engineDir, assetPath } = input;
  await replaceFolder(outputDir, async (staging) => {
    await writeFile(join(staging, 'index.html'), renderImageTrackingPage(config));
    const data = targetJson(config.target.file, targetCrop(target.width, target.height));
    await writeFile(join(staging, TARGET_JSON), JSON.stringify(data));
    await copyFiles(runtimeDir, staging, [
      'image-tracking.js',
      'image-tracking.css',
      'ar360.css',
      'aim-guide.js',
      'ambient.js',
      'come-back.js',
      'context-lost.js',
      'firework-shapes.js',
      'shapes.js',
      'spark-points.js',
      'start-trouble.js',
      'wake-lock.js',
      'lp-countdown.js',
      'lp-share.js',
      'lp-start-button.js',
      'open-on-phone.js',
      'part-appear.js',
      'part-info.js',
      'pick-up.js',
    ]);
    await copyThree(threeDir, staging);
    await writeQrScript(staging);
    // MIT などのライセンスは、エンジンのファイルを配るときに著作権表示とライセンス文を一緒に配ることを求める
    await copyFiles(engineDir, staging, ['xr.js', 'xr-tracking.js', '8thwall-licenses.txt']);
    for (const file of imageTrackingFiles(config)) {
      await copyFile(assetPath(file), join(staging, file));
    }
    await addFileVersions(staging, ['xr.js', 'xr-tracking.js']);
  });
}
