import type { ImageTrackingConfig } from '../imageTracking/config';
import type { UploadedImage } from '../projects/types';

/** かざす画像が、例に付いていた見本のままか（docs/specs/start-from-image-example.md） */
export const isSampleTarget = (
  { target }: Pick<ImageTrackingConfig, 'target'>,
  uploads: UploadedImage[],
): boolean => uploads.some(({ file, sample }) => sample === true && file === target.file);
