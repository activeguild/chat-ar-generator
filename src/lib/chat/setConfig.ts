import { type ArConfig, isImageTracking } from '../ar/config';
import { type Ar360Config, keepOmitted, keptNotice, parseAr360Config } from '../ar360/config';
import { countdownNotice } from '../ar360/countdown';
import { checkImages } from '../ar360/images';
import { placeObjects, resetsHeights, withoutHeights } from '../ar360/layout';
import { sceneName } from '../ar360/scenes';
import { checkImageTrackingAssets } from '../imageTracking/assets';
import { parseImageTrackingConfig, unknownUrlErrors } from '../imageTracking/config';
import type { ProjectRecord } from '../projects/store';
import { infoOf, keepInfoPhotos } from './infoPhoto';
import { missingLineupBadges, withoutNoBadges } from './lineupBadges';
import { lpNotice } from './lpNotice';
import { keepLpOmitted } from './lpOmitted';
import { keepObjectInfo, lostByKind } from './objectInfo';
import { keepPartFeatures } from './partFeatures';
import { keepPartInfo } from './partInfo';
import { keepPartMotion } from './partMotion';
import { keepPartPickUp } from './partPickUp';
import { keepPartScratch } from './partScratch';
import { isSampleTarget } from './sampleTarget';
import { keepShowOnPc } from './showOnPc';
import { missingStepIcons, withoutNoneIcons } from './stepIcons';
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

/**
 * 「らせん」から「個別に指定」に変えた書き出しに、高さの書き忘れがあれば Claude に返す文（無ければ null）。
 * らせんの高さはサーバーが計算していて Claude は知らず、省くと高さ 0 に並んで平らになる。
 * 物の足し引き・並べ替えがあると、どの物の高さか決められないので、補わずに値を伝えて書かせる
 */
function missingSpiralHeights(previous: Ar360Config | null, next: Ar360Config): string | null {
  if (previous?.layout.type !== 'spiral' || next.layout.type !== 'manual') return null;
  if (next.objects.every((o) => o.height !== undefined)) return null;
  const heights = placeObjects(previous.objects, previous.layout).map(({ height }, i) => {
    const { shape, label } = previous.objects[i] as Ar360Config['objects'][number];
    return `${i + 1} つ目 ${shape}${label === '' ? ' ' : `「${label}」`}${height}`;
  });
  return `objects: 「らせん」から manual に変えるときは、全部の物に height を書いてください（省くと高さ 0 に並び、らせんが平らになります）。いまの高さは、${heights.join('・')} です。動かさない物には、同じ物の値を書いてください`;
}

/**
 * 背景の景色を新しく決めた・変えた書き出しで、Claude に返す文（変えていなければ空文字）。
 * 合う景色が無いことを黙って似た景色を出すと、ユーザーは頼んだ場面が伝わっていないと受け取る（scene-background.md の R3）
 */
function sceneNotice(previous: Ar360Config | null, { background }: Ar360Config): string {
  if (background.type !== 'scene') return '';
  const before = previous?.background;
  if (before?.type === 'scene' && before.scene === background.scene) return '';
  return `背景は用意した景色の「${sceneName(background.scene)}」です。この名前で、どの景色にしたかをユーザーに伝えてください。ユーザーの話した場面とぴったり同じでなければ、ぴったりの景色が無いので近い景色にしたことと、自分の 360 度画像も使えることを必ず伝えてください。`;
}

/** 置いた物・部品の一覧 */
function itemsOf(config: ArConfig | null): object[] {
  if (config === null) return [];
  return isImageTracking(config) ? config.parts : config.objects;
}

/** 物・部品ごとの説明（info）。付けられない種類の部品は空にする */
const infosOf = (config: ArConfig | null) =>
  itemsOf(config).map((item) => ({ info: infoOf(item) }));

/** ツールの入力を確かめ、種類（arType）を付けた設定にする。360 度は省いた項目に前の値を引き継ぐ */
function parseInput(
  record: ProjectRecord,
  tool: ConfigTool,
  input: unknown,
): { ok: true; config: ArConfig; notice: string } | { ok: false; errors: string[] } {
  const fields = typeof input === 'object' && input !== null ? input : {};
  if (tool === SET_IMAGE_TRACKING_CONFIG) {
    // 360 度から切り替えたときは、かざす画像の前の値が無い
    const before = record.config !== null && isImageTracking(record.config) ? record.config : null;
    const parsed = parseImageTrackingConfig(
      { ...fields, arType: 'imageTracking' },
      before?.features,
    );
    if (!parsed.ok) return parsed;
    const { target, notice } = keepShowOnPc(
      before?.target ?? null,
      parsed.config.target,
      before !== null && isSampleTarget(before, record.uploads),
    );
    const pickUp = keepPartPickUp(before?.features ?? null, parsed.config.features);
    const features = keepPartFeatures(before?.features ?? null, pickUp.features);
    const motion = keepPartMotion(before?.parts ?? null, parsed.config.parts);
    const scratch = keepPartScratch(before?.parts ?? null, motion.parts);
    const info = keepPartInfo(before?.parts ?? null, scratch.parts);
    const photos = keepInfoPhotos(itemsOf(record.config), info.parts);
    const lost = before === null ? lostByKind(infosOf(record.config), infosOf(parsed.config)) : '';
    return {
      ok: true,
      config: { ...parsed.config, target, features: features.features, parts: photos.items },
      notice:
        notice +
        pickUp.notice +
        features.notice +
        motion.notice +
        scratch.notice +
        info.notice +
        photos.notice +
        lost,
    };
  }
  // 画像トラッキングから切り替えたときは、引き継ぐ前の 360 度の値が無い
  const previous = record.config === null || isImageTracking(record.config) ? null : record.config;
  const parsed = parseAr360Config({ ...fields, arType: 'ar360' }, previous);
  if (!parsed.ok) return parsed;
  const missing = missingSpiralHeights(previous, parsed.config);
  if (missing !== null) return { ok: false, errors: [missing] };
  const info = keepObjectInfo(previous?.objects ?? [], parsed.config.objects);
  const photos = keepInfoPhotos(itemsOf(record.config), info.objects);
  const next = { ...parsed.config, objects: photos.items };
  const heights = resetHeights(previous, keepOmitted(previous, next));
  return {
    ok: true,
    config: heights.config,
    notice:
      keptNotice(previous, parsed.config) +
      info.notice +
      photos.notice +
      (previous === null ? lostByKind(infosOf(record.config), infosOf(parsed.config)) : '') +
      heights.notice +
      sceneNotice(previous, heights.config),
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
  const previousLp = record.config?.lp ?? null;
  const missing = [missingStepIcons, missingLineupBadges].flatMap(
    (check) => check(previousLp, parsed.config.lp) ?? [],
  );
  if (missing.length > 0) return { ok: false, text: wrong(missing) };
  const { lp, notice: lpKeptNotice } = keepLpOmitted(
    previousLp,
    withoutNoBadges(withoutNoneIcons(parsed.config.lp)),
  );
  const config: ArConfig = { ...parsed.config, lp };
  const notice = parsed.notice + lpKeptNotice;
  const error = configError(config, record);
  if (error !== null) return { ok: false, text: error };
  try {
    await publish(config);
  } catch (cause) {
    console.error(cause);
    const message = cause instanceof Error ? cause.message : String(cause);
    return { ok: false, text: `書き出せませんでした: ${message}` };
  }
  const readable = lpNotice(previousLp, lp);
  const countdown = countdownNotice(previousLp, lp, Date.now());
  record.config = config;
  record.title = config.title;
  record.publishedVersion += 1;
  return {
    ok: true,
    text: `書き出しました（バージョン ${record.publishedVersion}）。ユーザーの画面のプレビューが更新されました。${notice}${countdown}${readable}`,
  };
}
