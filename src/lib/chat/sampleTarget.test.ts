import { describe, expect, it } from 'vitest';
import { isSampleTarget } from './sampleTarget';

describe('isSampleTarget', () => {
  const image = { width: 1200, height: 1600, bytes: 1 };
  const uploads = [
    { ...image, file: 'image-1.jpg', sample: true as const },
    { ...image, file: 'image-2.jpg' },
  ];

  it('かざす画像が見本の印の付いた画像のときだけ true', () => {
    expect(isSampleTarget({ target: { file: 'image-1.jpg' } }, uploads)).toBe(true);
    expect(isSampleTarget({ target: { file: 'image-2.jpg' } }, uploads)).toBe(false);
    expect(isSampleTarget({ target: { file: 'image-1.jpg' } }, [])).toBe(false);
  });
});
