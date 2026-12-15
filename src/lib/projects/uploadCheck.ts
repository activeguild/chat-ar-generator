import { IMAGE_MESSAGES, LP_IMAGE_LIMITS, UPLOAD_LIMITS } from '../ar360/images';
import type { UploadPurpose } from './types';

const MB = 1024 * 1024;

/** 動画・声の上限（サーバーが中身を調べて断る上限。画面はそのうち大きさと種類だけ先に見る） */
export const MEDIA_LIMITS = {
  video: { bytes: 50 * MB },
  audio: { bytes: 5 * MB },
  seconds: 60,
} as const;

/** 動画・声を断るときの文言（画面とサーバーで同じ） */
export const MEDIA_MESSAGES = {
  videoBytes: '動画は MP4 の 50 MB 以下にしてください',
  videoSeconds: '動画は 60 秒以下にしてください',
  videoCodec: '動画は映像が H.264 の MP4 にしてください',
  audio: '声は MP3 の 5 MB 以下・60 秒以下にしてください',
} as const;

const IMAGE_TYPES = ['image/jpeg', 'image/png'];

const RULES: Record<UploadPurpose, { bytes: number; types: string[]; message: string }> = {
  lp: { bytes: LP_IMAGE_LIMITS.bytes, types: IMAGE_TYPES, message: IMAGE_MESSAGES.lpImage },
  background: { bytes: UPLOAD_LIMITS.bytes, types: IMAGE_TYPES, message: IMAGE_MESSAGES.badImage },
  target: { bytes: UPLOAD_LIMITS.bytes, types: IMAGE_TYPES, message: IMAGE_MESSAGES.badImage },
  video: {
    bytes: MEDIA_LIMITS.video.bytes,
    types: ['video/mp4'],
    message: MEDIA_MESSAGES.videoBytes,
  },
  // Windows の一部のブラウザは MP3 を audio/mp3 と伝える
  audio: {
    bytes: MEDIA_LIMITS.audio.bytes,
    types: ['audio/mpeg', 'audio/mp3'],
    message: MEDIA_MESSAGES.audio,
  },
};

/** ファイルを選ぶ欄の accept */
export const UPLOAD_ACCEPT = Object.fromEntries(
  Object.entries(RULES).map(([purpose, rule]) => [purpose, rule.types.join(',')]),
) as Record<UploadPurpose, string>;

/**
 * 送る前に画面で断るときの文言。送ってよければ null。purpose はカードの用途（チャット欄からなら null）。
 * 種類が分からないファイル（type が空）は送り、サーバーが中身で判定する
 */
export function clientUploadError(
  file: { size: number; type: string },
  purpose: UploadPurpose | null,
): string | null {
  const rule = RULES[purpose ?? 'background'];
  const knownBad = file.type !== '' && !rule.types.includes(file.type);
  return file.size > rule.bytes || knownBad ? rule.message : null;
}
