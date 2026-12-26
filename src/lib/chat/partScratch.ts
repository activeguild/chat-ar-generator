import type { ImageTrackingPart } from '../imageTracking/config';
import { keepPartField } from './partField';
import type { Keepable } from './partPairs';

/** 銀色の面で隠せる部品か（docs/specs/part-scratch.md） */
const canCover = (part: ImageTrackingPart): part is Extract<Keepable, { type: 'image' | 'text' }> =>
  part.type === 'image' || part.type === 'text';

/** Claude が parts[].scratch を省いた書き出しに、前の「こすって出す」を残す。false は項目ごと消す */
export const keepPartScratch = (previous: ImageTrackingPart[] | null, next: ImageTrackingPart[]) =>
  keepPartField(
    { key: 'scratch', canHave: canCover, off: false, name: '「こすって出す」' },
    previous,
    next,
  );
