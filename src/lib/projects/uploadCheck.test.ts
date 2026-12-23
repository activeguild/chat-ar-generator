import { describe, expect, it } from 'vitest';
import { IMAGE_MESSAGES } from '../ar360/images';
import { clientUploadError, MEDIA_MESSAGES, UPLOAD_ACCEPT } from './uploadCheck';

const MB = 1024 * 1024;
const file = (size: number, type: string) => ({ size, type });

describe('clientUploadError', () => {
  it('チャット欄・背景・かざす画像: JPEG か PNG の 10 MB まで', () => {
    for (const purpose of ['background', 'target'] as const) {
      expect(clientUploadError(file(10 * MB, 'image/png'), purpose)).toBeNull();
      expect(clientUploadError(file(10 * MB, 'image/jpeg'), purpose)).toBeNull();
      expect(clientUploadError(file(10 * MB + 1, 'image/png'), purpose)).toBe(
        IMAGE_MESSAGES.badImage,
      );
      expect(clientUploadError(file(1, 'image/gif'), purpose)).toBe(IMAGE_MESSAGES.badImage);
    }
  });

  it('LP: JPEG か PNG の 5 MB まで', () => {
    expect(clientUploadError(file(5 * MB, 'image/png'), 'lp')).toBeNull();
    expect(clientUploadError(file(5 * MB + 1, 'image/png'), 'lp')).toBe(IMAGE_MESSAGES.lpImage);
    expect(clientUploadError(file(1, 'image/webp'), 'lp')).toBe(IMAGE_MESSAGES.lpImage);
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
      lp: 'image/jpeg,image/png',
      background: 'image/jpeg,image/png',
      target: 'image/jpeg,image/png',
      video: 'video/mp4',
      audio: 'audio/mpeg,audio/mp3',
    });
  });
});
