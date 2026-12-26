import { IMAGE_MESSAGES, type ImageLimits, LP_IMAGE_LIMITS, UPLOAD_LIMITS } from '../ar360/images';
import type { UploadPurpose } from './types';

const MB = 1024 * 1024;

/** 動画・声の上限（サーバーが中身を調べて断る上限。画面はそのうち大きさと種類だけ先に見る） */
export const MEDIA_LIMITS = {
  video: { bytes: 50 * MB },
  audio: { bytes: 5 * MB },
  seconds: 60,
} as const;

/**
 * 長さが上限の内か。秒に丸めて比べる（スマホで「1:00」と表示される動画は、実際には 60.02 秒ほどのことが多い）
 */
export function withinSeconds(seconds: number): boolean {
  return Math.round(seconds) <= MEDIA_LIMITS.seconds;
}

/** 動画・声を断るときの文言（画面とサーバーで同じ） */
export const MEDIA_MESSAGES = {
  videoBytes: '動画は MP4 の 50 MB 以下にしてください',
  videoSeconds: '動画は 60 秒以下にしてください',
  videoCodec: '動画は映像が H.264 の MP4 にしてください',
  videoLength: '動画の長さを読み取れませんでした。書き出し直した MP4 にしてください',
  videoFragmented:
    'この形の MP4（断片に分けたもの）は使えません。普通の MP4 で書き出し直してください',
  audio: '声は MP3 の 5 MB 以下・60 秒以下にしてください',
} as const;

/** 画像を選ぶ所に書いておく文（docs/specs/upload-auto-fit.md の R4） */
export const IMAGE_FIT_NOTE = '大きな画像は、使える大きさに自動で縮めます';

const LP_SEND = { limits: LP_IMAGE_LIMITS, message: IMAGE_MESSAGES.lpImage };
const BACKGROUND_SEND = { limits: UPLOAD_LIMITS, message: IMAGE_MESSAGES.badImage };
const TARGET_SEND = {
  limits: { bytes: UPLOAD_LIMITS.bytes, width: 4096, height: 4096 },
  message: IMAGE_MESSAGES.badImage,
};

/** 画像を送る前に縮めて収める上限と、収められずに断るときの文。縮めないもの（動画・声）は null */
export function imageSendRule(
  purpose: UploadPurpose,
): { limits: ImageLimits; message: string } | null {
  if (purpose === 'lp') return LP_SEND;
  if (purpose === 'background') return BACKGROUND_SEND;
  return purpose === 'target' ? TARGET_SEND : null;
}

/**
 * message は大きさを超えたとき、typeMessage は種類が違うとき（無ければ message）の文。
 * unlisted は、落とされれば受け付けるが、選ぶ欄には並べない種類
 */
type Rule = {
  bytes: number;
  types: string[];
  unlisted?: string[];
  message: string;
  typeMessage?: string;
};

// 使い道の上限には送る前に縮めて収める（imageSendRule）。ここではブラウザが読めずに固まるほど大きいものだけを断る
const IMAGE_RULE: Rule = {
  bytes: 100 * MB,
  types: ['image/jpeg', 'image/png', 'image/webp', 'image/avif'],
  // 選ぶ欄に並べると、iPhone の Safari が HEIC を JPEG に直さずに渡すようになる（docs/specs/image-formats.md の決定 3）
  unlisted: ['image/heic', 'image/heif'],
  message: '画像は 100 MB 以下にしてください',
  typeMessage: 'JPEG・PNG・WebP・AVIF の画像を選んでください',
};

const RULES: Record<UploadPurpose, Rule> = {
  lp: IMAGE_RULE,
  background: IMAGE_RULE,
  target: IMAGE_RULE,
  video: {
    bytes: MEDIA_LIMITS.video.bytes,
    types: ['video/mp4'],
    message: MEDIA_MESSAGES.videoBytes,
    typeMessage: MEDIA_MESSAGES.videoCodec,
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
 * 送る前に画面で断るときの文言。送ってよければ null。purpose はカードの用途（チャット欄からなら background）。
 * 種類が分からないファイル（type が空）は送り、サーバーが中身で判定する
 */
export function clientUploadError(
  file: { size: number; type: string },
  purpose: UploadPurpose,
): string | null {
  const rule = RULES[purpose];
  const types = ['', ...rule.types, ...(rule.unlisted ?? [])];
  if (!types.includes(file.type)) return rule.typeMessage ?? rule.message;
  return file.size > rule.bytes ? rule.message : null;
}
