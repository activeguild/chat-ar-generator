import { EXAMPLE_IDS } from '../ar360/examples';
import { IMAGE_EXAMPLE_IDS, type ImageExampleId } from '../imageTracking/examples';

/** トップの「例から始める」で選べるすべての例（360 度・画像トラッキング） */
export const ALL_EXAMPLE_IDS = [...EXAMPLE_IDS, ...IMAGE_EXAMPLE_IDS] as const;
export type AnyExampleId = (typeof ALL_EXAMPLE_IDS)[number];

export const isImageExample = (id: AnyExampleId): id is ImageExampleId =>
  (IMAGE_EXAMPLE_IDS as readonly string[]).includes(id);
