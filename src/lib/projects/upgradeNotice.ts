import { type ArConfig, isImageTracking } from '../ar/config';
import { sceneName } from '../ar360/scenes';
import type { ProjectRecord } from './store';
import type { TimelineItem } from './types';
import type { SavedVersion } from './versions';

type Published = Pick<ProjectRecord, 'config' | 'publishedVersion' | 'versions'>;

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * 前の版の作りで書き出してあった AR を書き出し直したときに、頼まれていないのに変わったことをユーザーに見せる文
 * （scene-background.md の R5・R13）。Claude に伝えてもらうと、返答の失敗で届かないことがあるので、会話に直接出す。
 * from は書き出し直す前、restored は「前の内容に戻す」で選んだ版
 */
export function upgradeNotices(from: Published, next: ArConfig, restored?: SavedVersion): string[] {
  const current = from.versions.find((v) => v.version === from.publishedVersion);
  if (from.config === null || current === undefined || isImageTracking(next)) return [];
  const tracking = isImageTracking(from.config);
  const notices: string[] = [];

  const { background } = next;
  const kept = !isImageTracking(from.config) && same(from.config.background, background);
  const replaced = restored === undefined ? kept && current.sceneReplaced : restored.sceneReplaced;
  if (replaced === true && background.type === 'scene') {
    notices.push(
      `色で描く背景をやめたため、背景が近い景色の「${sceneName(background.scene)}」に替わりました。ほかの景色や、自分の 360 度画像にも変えられます。`,
    );
  }

  // 画像トラッキングから 360 度の版に戻したときは、戻した版の始まり方と比べる
  const before = tracking ? restored : current;
  if (before !== undefined && before.startsOnScene !== true) {
    notices.push(
      `体験の始まりが、カメラの映像から 360 度の背景に変わりました。${
        next.ui.viewToggle === 'none'
          ? 'カメラの映像（実際の景色）に重ねたいときは、「背景の切り替え」を出すように頼んでください。'
          : 'カメラの映像（実際の景色）には、体験中の「カメラ」を押すと替わります。'
      }`,
    );
  }
  return notices;
}

/** 知らせを、最後のユーザーの発言のすぐ後に入れる（送った後はその発言が見える所まで動くので、見落とされにくい） */
export function withNotices(timeline: TimelineItem[], notices: string[]): TimelineItem[] {
  const at = timeline.findLastIndex((item) => item.kind === 'user') + 1;
  const items = notices.map((text): TimelineItem => ({ kind: 'notice', text }));
  return [...timeline.slice(0, at), ...items, ...timeline.slice(at)];
}
