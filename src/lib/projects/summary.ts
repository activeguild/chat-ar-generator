import { type ArConfig, isImageTracking } from '../ar/config.ts';
import type { ProjectData, ProjectSummary } from './types';

/** 一覧の 1 行。設定・会話は画面に送らず、種類と書き出しの状態だけを保存した内容から決める */
export function projectSummary(
  record: Pick<ProjectData, 'id' | 'title' | 'updatedAt' | 'config' | 'publishedVersion'>,
): ProjectSummary {
  const { id, title, updatedAt, config, publishedVersion } = record;
  return { id, title, updatedAt, arType: arTypeOf(config), published: publishedVersion > 0 };
}

function arTypeOf(config: ArConfig | null): ProjectSummary['arType'] {
  if (config === null) return null;
  return isImageTracking(config) ? 'imageTracking' : 'ar360';
}
