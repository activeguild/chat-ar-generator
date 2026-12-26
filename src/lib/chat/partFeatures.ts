import { carriedFireworkColors, FIREWORK_COLORS_RESET, fireworkColorsEntry } from '../ar360/config';
import type { ImageTrackingConfig } from '../imageTracking/config';

type Features = ImageTrackingConfig['features'];

const KEPT = [
  { key: 'tapSound', name: '押したときの音' },
  { key: 'ambientSound', name: '環境音' },
  { key: 'foundLight', name: '見つけたときの光' },
] as const;

/**
 * Claude が features.tapSound（image-tracking-tap-sound.md）・features.ambientSound（image-tracking-ambient-sound.md）・
 * features.foundLight（image-tracking-found-light.md）・features.fireworkColors（firework-colors.md）を省いた書き出しに前の値を残し、残したことを Claude に伝える文を返す。
 * 編集画面で付けた分が、別の頼みの書き出しで黙って消えないようにする
 */
export function keepPartFeatures(
  previous: Features | null,
  next: Features,
): { features: Features; notice: string } {
  let features = next;
  let notice = '';
  for (const { key, name } of KEPT) {
    const value = previous?.[key] ?? 'none';
    if (next[key] !== undefined || value === 'none') continue;
    features = { ...features, [key]: value };
    notice += `features.${key}（${value}）は書かれていなかったので、前の値を残しました。${name}を消すときは features.${key} に "none" を書いてください。`;
  }
  const fireworkColors = carriedFireworkColors(previous, next);
  if (fireworkColors !== undefined) {
    features = { ...features, fireworkColors };
    // 花火が OFF なら、色を残しても何も出ないので伝えない
    if (next.fireworks) {
      notice += `${fireworkColorsEntry(fireworkColors)}は書かれていなかったので、前の値を残しました。${FIREWORK_COLORS_RESET}`;
    }
  }
  return { features, notice };
}
