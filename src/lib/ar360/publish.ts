import { copyFile, mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { copyThree } from '../ar/oldSafari';
import type { Ar360Config } from './config';
import { imageFiles } from './images';
import { renderAr360Page } from './page';

export type PublishInput = {
  config: Ar360Config;
  outputDir: string;
  /** ar360.js / ar360.css / ambient.js / shapes.js のあるフォルダ */
  runtimeDir: string;
  /** three.module.js / three.core.js のあるフォルダ（three.module.js が three.core.js を読む） */
  threeDir: string;
  /** アップロードした画像の名前から、保存してある場所を返す */
  assetPath: (file: string) => string;
};

/**
 * outputDir.tmp に write で書き出してから outputDir と入れ替える。途中で失敗したら前のページを残す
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
  await rm(outputDir, { recursive: true, force: true });
  await rename(staging, outputDir);
}

/** from のフォルダから、同じ名前で to へ写す */
export async function copyFiles(from: string, to: string, names: string[]): Promise<void> {
  for (const name of names) await copyFile(join(from, name), join(to, name));
}

/** 生成ページを outputDir に書き出す。途中で失敗したら前のページを残す */
export async function publishAr360(input: PublishInput): Promise<void> {
  const { config, outputDir, runtimeDir, threeDir, assetPath } = input;
  await replaceFolder(outputDir, async (staging) => {
    await writeFile(join(staging, 'index.html'), renderAr360Page(config));
    await copyFiles(runtimeDir, staging, ['ar360.js', 'ar360.css', 'ambient.js', 'shapes.js']);
    await copyThree(threeDir, staging);
    for (const file of imageFiles(config)) {
      await copyFile(assetPath(file), join(staging, file));
    }
  });
}
