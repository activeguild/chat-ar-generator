import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PHOTO_FRAMES } from '../ar360/config';
import { imageInfo } from '../images/imageInfo';
import { photoFrameSampleImage, samplePhotoFrame } from './photoFrameSamples';

const frames = PHOTO_FRAMES.filter((p) => p !== 'none');

describe('写真の枠の見本（photo-frame-choice-samples.md）', () => {
  it('「なし」を除く枠と、見本の画像が過不足なくそろっている（足し方は仕様書の「見本の画像の作り方」）', () => {
    const files = readdirSync(join(process.cwd(), 'public/photo-frames')).map(
      (f) => `/photo-frames/${f}`,
    );
    expect(files.sort()).toEqual(frames.map(photoFrameSampleImage).sort());
  });

  it('見本の画像は 320×160 の JPEG で、1 枚 30 KB まで', () => {
    for (const frame of frames) {
      const bytes = readFileSync(join(process.cwd(), 'public', photoFrameSampleImage(frame)));
      expect({ frame, ...imageInfo(bytes) }).toMatchObject({
        frame,
        type: 'jpeg',
        width: 320,
        height: 160,
      });
      expect(bytes.length).toBeLessThanOrEqual(30 * 1024);
    }
  });

  it('前置きの付いた枠の値だけを、枠の見本として扱う', () => {
    expect(samplePhotoFrame('frame-sakura')).toBe('sakura');
    expect(samplePhotoFrame('frame-confetti')).toBe('confetti');
    for (const value of [
      'sakura',
      'frame-',
      'frame-none',
      'frame-heart',
      'frame-Sakura',
      'my-frame-sakura',
      'pattern-confetti',
      '',
    ]) {
      expect(samplePhotoFrame(value)).toBeUndefined();
    }
  });
});
