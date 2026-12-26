import { describe, expect, it } from 'vitest';
import { IMAGE_MESSAGES, type ImageLimits } from '../ar360/images';
import { fitsTarget } from '../imageTracking/target';
import { clientUploadError, imageSendRule, MEDIA_MESSAGES, UPLOAD_ACCEPT } from './uploadCheck';

const MB = 1024 * 1024;
const file = (size: number, type: string) => ({ size, type });

describe('clientUploadError', () => {
  it('画像: 使い道の上限を超えても（送る前に縮めるので）通し、100 MB を超えたら断る', () => {
    for (const purpose of ['lp', 'background', 'target'] as const) {
      expect(clientUploadError(file(100 * MB, 'image/png'), purpose)).toBeNull();
      expect(clientUploadError(file(100 * MB, 'image/jpeg'), purpose)).toBeNull();
      expect(clientUploadError(file(100 * MB + 1, 'image/png'), purpose)).toBe(
        '画像は 100 MB 以下にしてください',
      );
      expect(clientUploadError(file(1, 'image/gif'), purpose)).toBe(
        'JPEG・PNG・WebP・AVIF の画像を選んでください',
      );
    }
  });

  it('画像: WebP・AVIF・HEIC も、送る前に JPEG・PNG に直すので通す（image-formats.md の R1・R4）', () => {
    for (const type of ['webp', 'avif', 'heic', 'heif']) {
      for (const purpose of ['lp', 'background', 'target'] as const) {
        expect(clientUploadError(file(100 * MB, `image/${type}`), purpose)).toBeNull();
        expect(clientUploadError(file(100 * MB + 1, `image/${type}`), purpose)).toBe(
          '画像は 100 MB 以下にしてください',
        );
      }
      expect(clientUploadError(file(1, `image/${type}`), 'video')).toBe(MEDIA_MESSAGES.videoCodec);
    }
  });

  it('動画: MP4 の 50 MB まで', () => {
    expect(clientUploadError(file(50 * MB, 'video/mp4'), 'video')).toBeNull();
    expect(clientUploadError(file(50 * MB + 1, 'video/mp4'), 'video')).toBe(
      MEDIA_MESSAGES.videoBytes,
    );
    // 種類の違う動画（MOV・WebM）は、大きさではなく方式の文で断る
    expect(clientUploadError(file(1, 'video/quicktime'), 'video')).toBe(MEDIA_MESSAGES.videoCodec);
    expect(clientUploadError(file(1, 'video/webm'), 'video')).toBe(MEDIA_MESSAGES.videoCodec);
  });

  it('声: MP3 の 5 MB まで', () => {
    expect(clientUploadError(file(5 * MB, 'audio/mpeg'), 'audio')).toBeNull();
    expect(clientUploadError(file(5 * MB + 1, 'audio/mpeg'), 'audio')).toBe(MEDIA_MESSAGES.audio);
    expect(clientUploadError(file(1, 'audio/wav'), 'audio')).toBe(MEDIA_MESSAGES.audio);
    // Windows の一部のブラウザは MP3 を audio/mp3 と伝える
    expect(clientUploadError(file(1, 'audio/mp3'), 'audio')).toBeNull();
  });

  it('種類が分からないファイル（type が空）は大きさだけ見て送る（サーバーが中身で判定する）', () => {
    expect(clientUploadError(file(1, ''), 'video')).toBeNull();
    expect(clientUploadError(file(1, ''), 'background')).toBeNull();
    expect(clientUploadError(file(50 * MB + 1, ''), 'video')).toBe(MEDIA_MESSAGES.videoBytes);
  });
});

describe('UPLOAD_ACCEPT', () => {
  it('用途ごとに選べるファイルの種類', () => {
    expect(UPLOAD_ACCEPT).toEqual({
      lp: 'image/jpeg,image/png,image/webp,image/avif',
      background: 'image/jpeg,image/png,image/webp,image/avif',
      target: 'image/jpeg,image/png,image/webp,image/avif',
      video: 'video/mp4',
      audio: 'audio/mpeg,audio/mp3',
    });
  });
});

describe('imageSendRule', () => {
  it('画像の使い道ごとに、縮めて収める上限と、収められなかったときの文を返す', () => {
    expect(imageSendRule('lp')).toEqual({
      limits: { bytes: 5 * MB, width: 4096, height: 4096 },
      message: IMAGE_MESSAGES.lpImage,
    });
    expect(imageSendRule('background')).toEqual({
      limits: { bytes: 10 * MB, width: 8192, height: 4096 },
      message: IMAGE_MESSAGES.badImage,
    });
    expect(imageSendRule('target')).toEqual({
      limits: { bytes: 10 * MB, width: 4096, height: 4096 },
      message: IMAGE_MESSAGES.badImage,
    });
  });

  it('かざす画像を縮める上限は、サーバーが受け付ける上限と同じ', () => {
    const { width, height } = (imageSendRule('target') as { limits: ImageLimits }).limits;
    expect(fitsTarget(width, 3000)).toBe(true);
    expect(fitsTarget(width + 1, 3000)).toBe(false);
    expect(fitsTarget(3000, height)).toBe(true);
    expect(fitsTarget(3000, height + 1)).toBe(false);
  });

  it('動画・声は縮めない', () => {
    expect(imageSendRule('video')).toBeNull();
    expect(imageSendRule('audio')).toBeNull();
  });
});
