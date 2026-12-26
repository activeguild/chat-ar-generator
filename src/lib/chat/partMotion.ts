import type { ImageTrackingPart } from '../imageTracking/config';
import { keepPartField } from './partField';
import type { Keepable } from './partPairs';

/** 出た後の動きを付けられる部品か（docs/specs/part-motion.md） */
export const canMove = (part: ImageTrackingPart): part is Keepable =>
  part.type === 'shape' || part.type === 'image' || part.type === 'text' || part.type === 'link';

/** Claude が parts[].motion（part-motion.md）を省いた書き出しに、前の動きを残す。still（動かない）は項目ごと消す */
export const keepPartMotion = (previous: ImageTrackingPart[] | null, next: ImageTrackingPart[]) =>
  keepPartField({ key: 'motion', canHave: canMove, off: 'still', name: '動き' }, previous, next);
