import { AMBIENT_SOUNDS, TAP_SOUNDS } from '../ar360/config';

/**
 * 聞いて選ぶ選択肢の value。rain・waves のような値は、周囲の演出や LP の背景の模様でも使われるので、
 * 前置きを付けて区別する（docs/specs/sound-choice-samples.md）
 */
const PREFIX = 'sound-';
/** 押したときの音の前置き。tap- だと、きらめき（sparkle）を持つ押したときの演出と紛れる（docs/specs/tap-sound-choice-samples.md） */
const TAP_PREFIX = 'tapsound-';

const sounds: readonly string[] = AMBIENT_SOUNDS.filter((sound) => sound !== 'none');
const tapSounds: readonly string[] = TAP_SOUNDS.filter((sound) => sound !== 'none');

/** 選択肢の value が指す環境音。環境音の選択肢でなければ undefined */
export function sampleSound(value: string): string | undefined {
  return valueAfter(PREFIX, sounds, value);
}

/** 選択肢の value が指す押したときの音。その選択肢でなければ undefined */
export function sampleTapSound(value: string): string | undefined {
  return valueAfter(TAP_PREFIX, tapSounds, value);
}

function valueAfter(prefix: string, known: readonly string[], value: string): string | undefined {
  if (!value.startsWith(prefix)) return undefined;
  const rest = value.slice(prefix.length);
  return known.includes(rest) ? rest : undefined;
}
