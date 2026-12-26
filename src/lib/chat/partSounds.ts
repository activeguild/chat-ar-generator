import type { ImageTrackingConfig } from '../imageTracking/config';

type Features = ImageTrackingConfig['features'];

const SOUNDS = [
  { key: 'tapSound', name: '押したときの音' },
  { key: 'ambientSound', name: '環境音' },
] as const;

/**
 * Claude が features.tapSound（image-tracking-tap-sound.md）・features.ambientSound（image-tracking-ambient-sound.md）を
 * 省いた書き出しに前の音を残し、残したことを Claude に伝える文を返す。編集画面で付けた分が、別の頼みの書き出しで
 * 黙って消えないようにする
 */
export function keepPartSounds(
  previous: Features | null,
  next: Features,
): { features: Features; notice: string } {
  let features = next;
  let notice = '';
  for (const { key, name } of SOUNDS) {
    const sound = previous?.[key] ?? 'none';
    if (next[key] !== undefined || sound === 'none') continue;
    features = { ...features, [key]: sound };
    notice += `features.${key}（${sound}）は書かれていなかったので、前の値を残しました。${name}を消すときは features.${key} に "none" を書いてください。`;
  }
  return { features, notice };
}
