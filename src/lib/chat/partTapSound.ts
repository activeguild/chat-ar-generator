import { type ImageTrackingConfig, playsPartTapSound } from '../imageTracking/config';

type Features = ImageTrackingConfig['features'];

/**
 * Claude が features.tapSound（image-tracking-tap-sound.md）を省いた書き出しに前の音を残し、残したことを Claude に
 * 伝える文を返す。編集画面で付けた分が、別の頼みの書き出しで黙って消えないようにする
 */
export function keepPartTapSound(
  previous: Features | null,
  next: Features,
): { features: Features; notice: string } {
  if (next.tapSound !== undefined || previous === null || !playsPartTapSound(previous)) {
    return { features: next, notice: '' };
  }
  const { tapSound } = previous;
  return {
    features: { ...next, tapSound },
    notice: `features.tapSound（${tapSound}）は書かれていなかったので、前の値を残しました。押したときの音を消すときは features.tapSound に "none" を書いてください。`,
  };
}
