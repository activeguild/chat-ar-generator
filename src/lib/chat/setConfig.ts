import { type ArConfig, isImageTracking } from '../ar/config';
import { type Ar360Config, keepOmitted, keptNotice, parseAr360Config } from '../ar360/config';
import { checkImages } from '../ar360/images';
import { placeObjects, resetsHeights, withoutHeights } from '../ar360/layout';
import { checkImageTrackingAssets } from '../imageTracking/assets';
import { parseImageTrackingConfig, unknownUrlErrors } from '../imageTracking/config';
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

const HEIGHTS_RESET =
  '並べ方を変えたので、objects の height は外し、新しい並べ方の高さにしました。高さを変えたい物があるときは、同じ並べ方のままその物に height を書いて、もう一度書き出してください。';

/** 並べ方を変えた書き出しに、Claude が前の並べ方の高さを写してくることがある。残すと新しい並びにならないので外す */
function resetHeights(
  previous: Ar360Config | null,
  next: Ar360Config,
): { config: Ar360Config; notice: string } {
  const reset = previous !== null && resetsHeights(previous.layout.type, next.layout.type);
  if (!reset || next.objects.every((o) => o.height === undefined)) {
    return { config: next, notice: '' };
  }
  return { config: { ...next, objects: withoutHeights(next.objects) }, notice: HEIGHTS_RESET };
}

const HEIGHTS_KEPT =
  'height を書いていない物は、「らせん」のときの高さを残しました。変えたい物には height を書いて、もう一度書き出してください。';

/**
 * 「らせん」から「個別に指定」に変えた書き出しで、Claude が書かなかった高さを補う（らせんでは高さを書かないよう
 * 伝えているので、1 つだけ動かすときに書き忘れやすい）。補わないと全部が高さ 0 になり、らせんが平らになる
 */
function keepSpiralHeights(
  previous: Ar360Config | null,
  next: Ar360Config,
): { config: Ar360Config; notice: string } {
  const same = { config: next, notice: '' };
  if (previous?.layout.type !== 'spiral' || next.layout.type !== 'manual') return same;
  if (next.objects.every((o) => o.height !== undefined)) return same;
  const before = placeObjects(previous.objects, previous.layout);
  const objects = next.objects.map((o, i) => {
    const height = o.height ?? before[i]?.height;
    return height === undefined ? o : { ...o, height };
  });
  return { config: { ...next, objects }, notice: HEIGHTS_KEPT };
}

/** ツールの入力を確かめ、種類（arType）を付けた設定にする。360 度は省いた項目に前の値を引き継ぐ */
function parseInput(
  record: ProjectRecord,
  tool: ConfigTool,
  input: unknown,
): { ok: true; config: ArConfig; notice: string } | { ok: false; errors: string[] } {
  const fields = typeof input === 'object' && input !== null ? input : {};
  if (tool === SET_IMAGE_TRACKING_CONFIG) {
    const parsed = parseImageTrackingConfig({ ...fields, arType: 'imageTracking' });
    return parsed.ok ? { ...parsed, notice: '' } : parsed;
  }
  // 画像トラッキングから切り替えたときは、引き継ぐ前の 360 度の値が無い
  const previous = record.config === null || isImageTracking(record.config) ? null : record.config;
  const parsed = parseAr360Config({ ...fields, arType: 'ar360' }, previous);
  if (!parsed.ok) return parsed;
  const reset = resetHeights(previous, keepOmitted(previous, parsed.config));
  const heights = keepSpiralHeights(previous, reset.config);
  return {
    ok: true,
    config: heights.config,
    notice: keptNotice(previous, parsed.config) + reset.notice + heights.notice,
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
