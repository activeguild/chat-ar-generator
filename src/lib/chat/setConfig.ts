import { type ArConfig, isImageTracking } from '../ar/config';
import { keepOmitted, keptNotice, parseAr360Config } from '../ar360/config';
import { checkImages } from '../ar360/images';
import { checkImageTrackingAssets } from '../imageTracking/assets';
import {
  keepOmittedEffects,
  parseImageTrackingConfig,
  unknownUrlErrors,
} from '../imageTracking/config';
import type { ProjectRecord } from '../projects/store';
import { type SET_AR_CONFIG, SET_IMAGE_TRACKING_CONFIG } from './tools';

export type ConfigTool = typeof SET_AR_CONFIG | typeof SET_IMAGE_TRACKING_CONFIG;

/** 設定の書き出しの結果。text は Claude に返す文 */
export type SetConfigOutcome = { ok: boolean; text: string };

const wrong = (errors: string[]) => `設定に誤りがあります:\n${errors.join('\n')}`;

/**
 * 形の決まりを通った設定が、プロジェクトの素材と会話に合うかを確かめる（アップロード済みか・用途の上限・
 * リンクの URL をユーザーが自分で打ったか）。問題なければ null、あれば Claude（または編集画面）に返す文
 */
export function configError(
  config: ArConfig,
  record: Pick<ProjectRecord, 'uploads' | 'media' | 'typedTexts'>,
): string | null {
  if (!isImageTracking(config)) {
    const errors = checkImages(config, record.uploads);
    return errors.length === 0 ? null : wrong(errors);
  }
  const errors = [
    ...unknownUrlErrors(config, record.typedTexts),
    ...checkImageTrackingAssets(config, record.uploads, record.media),
  ];
  return errors.length === 0 ? null : wrong(errors);
}

/** ツールの入力を確かめ、種類（arType）を付けた設定にする。省いた任意の項目には前の値を引き継ぐ */
function parseInput(
  record: ProjectRecord,
  tool: ConfigTool,
  input: unknown,
): { ok: true; config: ArConfig; notice: string } | { ok: false; errors: string[] } {
  const fields = typeof input === 'object' && input !== null ? input : {};
  if (tool === SET_IMAGE_TRACKING_CONFIG) {
    // 360 度から切り替えたときは、引き継ぐ前の画像トラッキングの値が無い
    const before = record.config !== null && isImageTracking(record.config) ? record.config : null;
    const kept = keepOmittedEffects(before, { ...fields });
    const parsed = parseImageTrackingConfig({ ...kept.input, arType: 'imageTracking' });
    return parsed.ok ? { ...parsed, notice: kept.notice } : parsed;
  }
  const parsed = parseAr360Config({ ...fields, arType: 'ar360' });
  if (!parsed.ok) return parsed;
  // 画像トラッキングから切り替えたときは、引き継ぐ前の 360 度の値が無い
  const previous = record.config === null || isImageTracking(record.config) ? null : record.config;
  return {
    ok: true,
    config: keepOmitted(previous, parsed.config),
    notice: keptNotice(previous, parsed.config),
  };
}

/**
 * set_ar_config / set_image_tracking_config を処理する（API と Claude Code の両方の経路で使う）。
 * 書き出せたら record の設定・題名・版を進める
 */
export async function setConfig(
  record: ProjectRecord,
  tool: ConfigTool,
  input: unknown,
  publish: (config: ArConfig) => Promise<void>,
): Promise<SetConfigOutcome> {
  const parsed = parseInput(record, tool, input);
  if (!parsed.ok) return { ok: false, text: wrong(parsed.errors) };
  const { config, notice } = parsed;
  const error = configError(config, record);
  if (error !== null) return { ok: false, text: error };
  try {
    await publish(config);
  } catch (cause) {
    console.error(cause);
    const message = cause instanceof Error ? cause.message : String(cause);
    return { ok: false, text: `書き出せませんでした: ${message}` };
  }
  record.config = config;
  record.title = config.title;
  record.publishedVersion += 1;
  return {
    ok: true,
    text: `書き出しました（バージョン ${record.publishedVersion}）。ユーザーの画面のプレビューが更新されました。${notice}`,
  };
}
