import { type ArConfig, isImageTracking } from '../ar/config.ts';
import type { ProjectData, ProjectSummary } from './types';

/** 一覧の 1 行。設定・会話は画面に送らず、種類・書き出しの状態・見本の画像の場所だけを保存した内容から決める */
export function projectSummary(
  record: Pick<ProjectData, 'id' | 'title' | 'updatedAt' | 'config' | 'publishedVersion'>,
): ProjectSummary {
  const { id, title, updatedAt, config, publishedVersion } = record;
  return {
    id,
    title,
    updatedAt,
    arType: arTypeOf(config),
    published: publishedVersion > 0,
    thumbnail: thumbnailOf(id, config),
  };
}

/** 360 度は背景、画像トラッキングはかざす画像。景色は、一覧に向いた小さい見本が別にある */
function thumbnailOf(id: string, config: ArConfig | null): string | null {
  if (config === null) return null;
  if (isImageTracking(config)) return `/ar/${id}/${config.target.file}`;
  const { background } = config;
  return background.type === 'scene'
    ? `/scenes/${background.scene}.jpg`
    : `/ar/${id}/${background.file}`;
}

function arTypeOf(config: ArConfig | null): ProjectSummary['arType'] {
  if (config === null) return null;
  return isImageTracking(config) ? 'imageTracking' : 'ar360';
}
