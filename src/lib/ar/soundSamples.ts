import { AMBIENT_SOUNDS } from '../ar360/config';

/**
 * 聞いて選ぶ選択肢の value。rain・waves のような値は、周囲の演出や LP の背景の模様でも使われるので、
 * 前置きを付けて区別する（docs/specs/sound-choice-samples.md）
 */
const PREFIX = 'sound-';

const sounds: readonly string[] = AMBIENT_SOUNDS.filter((sound) => sound !== 'none');

/** 選択肢の value が指す環境音。環境音の選択肢でなければ undefined */
export function sampleSound(value: string): string | undefined {
  if (!value.startsWith(PREFIX)) return undefined;
  const sound = value.slice(PREFIX.length);
  return sounds.includes(sound) ? sound : undefined;
}
