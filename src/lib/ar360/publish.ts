import { copyFile, mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Ar360Config } from './config';
import { renderAr360Page } from './page';

export type PublishInput = {
  config: Ar360Config;
  outputDir: string;
  /** ar360.js / ar360.css のあるフォルダ */
  runtimeDir: string;
  /** three.module.js / three.core.js のあるフォルダ（three.module.js が three.core.js を読む） */
  threeDir: string;
  /** アップロード済みの 360 度画像のパス */
  pano: string | null;
};

/** 生成ページを outputDir に書き出す。途中で失敗したら前のページを残す */
export async function publishAr360(input: PublishInput): Promise<void> {
  const { config, outputDir, runtimeDir, threeDir, pano } = input;
  if (config.background.type === 'image' && pano === null) {
    throw new Error('360 度画像がまだアップロードされていません');
  }

  const staging = `${outputDir}.tmp`;
  await rm(staging, { recursive: true, force: true });
  await mkdir(staging, { recursive: true });
  try {
    await writeFile(join(staging, 'index.html'), renderAr360Page(config));
    await copyFile(join(runtimeDir, 'ar360.js'), join(staging, 'ar360.js'));
    await copyFile(join(runtimeDir, 'ar360.css'), join(staging, 'ar360.css'));
    await copyFile(join(threeDir, 'three.module.js'), join(staging, 'three.module.js'));
    await copyFile(join(threeDir, 'three.core.js'), join(staging, 'three.core.js'));
    if (config.background.type === 'image') {
      await copyFile(pano as string, join(staging, config.background.file));
    }
  } catch (error) {
    await rm(staging, { recursive: true, force: true });
    throw error;
  }
  await rm(outputDir, { recursive: true, force: true });
  await rename(staging, outputDir);
}
