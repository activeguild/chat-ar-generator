import { z } from 'zod';
import {
  Ambient,
  Color,
  errorMap,
  ImageFile,
  issueMessages,
  LpSchema,
  lpErrors,
  OBJECT_SHAPES,
  Position,
} from '../ar360/config.ts';

/** アップロードした動画・声の名前。生成ページのフォルダ内のファイルだけを指す（パスや URL を書かせない） */
export const VIDEO_FILE = /^video-[1-9][0-9]*\.mp4$/;
export const AUDIO_FILE = /^audio-[1-9][0-9]*\.mp3$/;

const VideoFile = z
  .string()
  .regex(VIDEO_FILE, 'アップロードした動画の名前（例 video-1.mp4）にしてください');
const AudioFile = z
  .string()
  .regex(AUDIO_FILE, 'アップロードした声の名前（例 audio-1.mp3）にしてください');

/** プリセット（R3）。中身は presets.ts */
export const IMAGE_TRACKING_PRESET_IDS = [
  'moviePoster',
  'popOut',
  'infoCard',
  'talkingCharacter',
  'fireworks',
  'guideVideo',
  'popUpBook',
  'slideshow',
] as const;
export type ImageTrackingPresetId = (typeof IMAGE_TRACKING_PRESET_IDS)[number];

export const APPEARS = ['instant', 'fade', 'pop'] as const;
export const MAX_PARTS = 20;
export const MAX_LINKS = 3;
export const MIN_SLIDES = 2;
export const MAX_SLIDES = 10;
export const MAX_DELAY = 10;
/** 中心の周りを回る速さ（R24）。1 周にかかる秒数は runtime/image-tracking.js が持つ */
export const ORBITS = ['slow', 'normal', 'fast'] as const;
export const TAP_TYPES = ['confetti', 'sparkle'] as const;

const Url = z
  .string()
  .max(2000)
  .refine((value) => value.startsWith('https://') && URL.canParse(value), {
    message: 'リンクは https:// で始まる URL にしてください',
  });

const Link = z.object({ label: z.string().min(1).max(20), url: Url }).strict();

/**
 * 部品の置き場所。かざす画像の中心が原点で、画像の幅を 1 とする（x は右・y は上・z は画像の面から手前）。
 * size は部品の幅（画像の幅に対する割合）、tilt は画像の面に寝かせる 0 度〜立てる 90 度
 */
const placement = {
  x: z.number().min(-1.5).max(1.5),
  y: z.number().min(-1.5).max(1.5),
  z: z.number().min(0).max(1),
  size: z.number().min(0.05).max(2),
  tilt: z.number().min(0).max(90),
  appear: z.enum(APPEARS),
  /** 動画が終わってから出す（動画の部品が 1 つあり、くり返さないときだけ） */
  afterVideo: z.boolean().optional(),
  /** 出るまでの待ち時間（秒）。見つけてから（動画の後に出す部品は動画が終わってから）数える。無ければ 0 */
  delay: z.number().min(0).max(MAX_DELAY).optional(),
};

export const PART_TYPES = [
  'video',
  'image',
  'shape',
  'text',
  'card',
  'character',
  'link',
  'slides',
  'narration',
] as const;

/**
 * 部品の形。orbits は「かざす画像の中心の周りを回る」（3D の形・画像・文字だけ。無ければ回らない）に書ける値。
 * 設定には速さだけを残し、Claude のツールの入力では、回すのをやめる "none" も受け付ける（決定 86）
 */
const partUnion = <T extends readonly [string, ...string[]]>(orbits: T) => {
  const orbit = { orbit: z.enum(orbits).optional() };
  return z.discriminatedUnion('type', [
    z
      .object({
        type: z.literal('video'),
        file: VideoFile,
        /** 画像全体にぴったり重ねる（このとき置き場所は画像に合わせ、x・y・z・size・tilt は使わない） */
        fitImage: z.boolean(),
        loop: z.boolean(),
        ...placement,
      })
      .strict(),
    z.object({ type: z.literal('image'), file: ImageFile, ...placement, ...orbit }).strict(),
    z
      .object({
        type: z.literal('shape'),
        shape: z.enum(OBJECT_SHAPES),
        color: Color,
        spin: z.boolean(),
        ...placement,
        ...orbit,
      })
      .strict(),
    z
      .object({
        type: z.literal('text'),
        text: z
          .string()
          .min(1)
          .max(30)
          .refine((value) => !/[\r\n]/.test(value), {
            message: '文字の部品は 1 行にしてください（改行を入れない）',
          }),
        color: Color,
        ...placement,
        ...orbit,
      })
      .strict(),
    z
      .object({
        type: z.literal('card'),
        heading: z.string().min(1).max(30),
        text: z.string().max(200),
        file: ImageFile.optional(),
        links: z.array(Link).max(MAX_LINKS),
        color: Color,
        textColor: Color,
        ...placement,
      })
      .strict(),
    z
      .object({
        type: z.literal('character'),
        /** image = 透過 PNG（弾むように動く）、greenScreen = グリーンバックで撮った MP4（緑を抜く） */
        media: z.enum(['image', 'greenScreen']),
        file: z.string(),
        /** 吹き出しの文（順に出す）。透過 PNG のときだけ */
        lines: z.array(z.string().min(1).max(60)).max(3),
        voice: AudioFile.optional(),
        ...placement,
      })
      .strict(),
    z
      .object({
        type: z.literal('link'),
        label: z.string().min(1).max(20),
        url: Url,
        color: Color,
        textColor: Color,
        ...placement,
      })
      .strict(),
    z
      .object({
        type: z.literal('slides'),
        /** ページにする画像（順に見せる。板の形は 1 枚目の縦横の比） */
        files: z.array(ImageFile).min(MIN_SLIDES).max(MAX_SLIDES),
        ...placement,
      })
      .strict(),
    // 声だけの部品。画面に出さないので置き場所と登場の仕方は使わない（ほかの部品と形をそろえるために持つ）
    z.object({ type: z.literal('narration'), file: AudioFile, ...placement }).strict(),
  ]);
};
const Part = partUnion(ORBITS);
/** Claude のツールの入力の部品（setConfig が orbit "none" を外してから、設定として確かめる） */
export const ToolInputPart = partUnion(['none', ...ORBITS] as const);

/** 画面を押したときに画像の上から降らせる粒（R25） */
const Tap = z.discriminatedUnion('type', [
  z.object({ type: z.literal('none') }).strict(),
  z.object({ type: z.enum(TAP_TYPES), colors: z.array(Color).min(1).max(3) }).strict(),
]);
export type Tap = z.infer<typeof Tap>;

export type ImageTrackingPart = z.infer<typeof Part>;

export const ImageTrackingConfigSchema = z
  .object({
    arType: z.literal('imageTracking'),
    preset: z.enum(IMAGE_TRACKING_PRESET_IDS),
    title: z.string().min(1).max(40),
    description: z.string().max(200),
    /** かざす画像（「かざす画像」のカードから送った画像だけ。checkImageTrackingAssets で確かめる） */
    target: z.object({ file: ImageFile }).strict(),
    parts: z.array(Part).min(1).max(MAX_PARTS),
    features: z.object({ fireworks: z.boolean(), ambient: Ambient, tap: Tap.optional() }).strict(),
    lp: LpSchema,
    ui: z.object({ sound: Position }).strict(),
  })
  .strict();

export type ImageTrackingConfig = z.infer<typeof ImageTrackingConfigSchema>;

export type ImageTrackingParseResult =
  | { ok: true; config: ImageTrackingConfig }
  | { ok: false; errors: string[] };

/** 設定の中のリンクの URL（解説カードのリンクとリンクのボタン） */
export function linkUrls(config: ImageTrackingConfig): string[] {
  return config.parts.flatMap((part) => {
    if (part.type === 'link') return [part.url];
    if (part.type === 'card') return part.links.map((l) => l.url);
    return [];
  });
}

/** 音の出る部品（動画・ナレーション・グリーンバックのキャラクター・声のあるキャラクター）があるか */
export function hasSound(config: ImageTrackingConfig): boolean {
  return config.parts.some(
    (p) =>
      p.type === 'video' ||
      p.type === 'narration' ||
      (p.type === 'character' && (p.media === 'greenScreen' || p.voice !== undefined)),
  );
}

function characterErrors(part: Extract<ImageTrackingPart, { type: 'character' }>, i: number) {
  const errors: string[] = [];
  const at = `parts.${i}`;
  if (part.media === 'image') {
    if (!ImageFile.safeParse(part.file).success) {
      errors.push(
        `${at}.file: 透過 PNG のキャラクターはアップロードした画像の名前（例 image-1.png）にしてください`,
      );
    }
    if (part.lines.length === 0) {
      errors.push(`${at}.lines: 透過 PNG のキャラクターには吹き出しの文を 1〜3 個書いてください`);
    }
  } else {
    if (!VideoFile.safeParse(part.file).success) {
      errors.push(
        `${at}.file: グリーンバックのキャラクターはアップロードした動画の名前（例 video-1.mp4）にしてください`,
      );
    }
    if (part.lines.length > 0 || part.voice !== undefined) {
      errors.push(
        `${at}: グリーンバックの動画のキャラクターには lines と voice を書けません（声と動きは動画に入れる）`,
      );
    }
  }
  return errors;
}

/** 動画のほかに、1 つの AR に 1 つまでの部品 */
const SINGLE_PARTS = [
  ['character', 'キャラクター'],
  ['slides', 'ページ送り'],
  ['narration', 'ナレーション'],
] as const;

/** 項目をまたいだ決まり（スキーマの形だけでは表せないもの） */
function crossCheck(config: ImageTrackingConfig): string[] {
  const errors: string[] = [...lpErrors(config.lp)];
  const { parts } = config;
  const videos = parts.filter((p) => p.type === 'video');
  if (videos.length > 1) errors.push('parts: 動画の部品は 1 つまでです');
  for (const [type, name] of SINGLE_PARTS) {
    if (parts.filter((p) => p.type === type).length > 1) {
      errors.push(`parts: ${name}の部品は 1 つまでです`);
    }
  }
  if (linkUrls(config).length > MAX_LINKS) errors.push(`parts: リンクは ${MAX_LINKS} 個までです`);
  const video = videos[0];
  parts.forEach((part, i) => {
    if (part.type === 'character') errors.push(...characterErrors(part, i));
    if (part.afterVideo !== true) return;
    if (part.type === 'video') {
      errors.push(`parts.${i}.afterVideo: 動画の部品そのものには書けません`);
    } else if (video === undefined || video.loop) {
      errors.push(`parts.${i}.afterVideo: くり返さない動画の部品があるときだけ書けます`);
    }
  });
  if (config.ui.sound !== 'none' && !hasSound(config)) {
    errors.push('ui.sound: 音のボタンは、動画か声のある部品があるときだけ出せます');
  }
  return errors;
}

export function parseImageTrackingConfig(value: unknown): ImageTrackingParseResult {
  const result = ImageTrackingConfigSchema.safeParse(value, { errorMap });
  if (!result.success) {
    // かざす画像は AR の要なので、汎用の「必須です」ではなく何をすればよいかを返す
    const errors = issueMessages(result.error).map((m) =>
      m === 'target: 必須です' ? 'target: かざす画像を 1 枚指定してください' : m,
    );
    return { ok: false, errors };
  }
  const errors = crossCheck(result.data);
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, config: result.data };
}

// URL に使える文字。そのうち句読点にもなる文字（. , ) など）は、後ろに URL の文字が続くときだけ URL の続きとみなす
const URL_CHAR = /[A-Za-z0-9\-_~/?#[\]@!$&'()*+,;=%:.]/;
const URL_BODY = /[A-Za-z0-9\-_~/?#@$&*+=%]/;

function continuesUrl(text: string, at: number): boolean {
  const next = text[at];
  if (next === undefined || !URL_CHAR.test(next)) return false;
  return URL_BODY.test(next) || continuesUrl(text, at + 1);
}

/** text の中に url が、途中で切られずに（後ろに URL の続きが無い形で）書かれているか */
function writesUrl(text: string, url: string): boolean {
  for (let at = text.indexOf(url); at !== -1; at = text.indexOf(url, at + 1)) {
    if (!continuesUrl(text, at + url.length)) return true;
  }
  return false;
}

/**
 * ユーザーがこの会話で書いていないリンクの URL を、Claude に直させる文にする（R7）。
 * Claude が URL を作り出したり書き換えたり（途中で切ったり）しないことを、指示だけに頼らずここで担保する
 */
export function unknownUrlErrors(config: ImageTrackingConfig, userTexts: string[]): string[] {
  return [...new Set(linkUrls(config))]
    .filter((url) => !userTexts.some((text) => writesUrl(text, url)))
    .map(
      (url) =>
        `リンクの URL はユーザーが書いたものだけを使えます（${url} はユーザーの発言にありません。ユーザーに URL を聞き、書かれたとおりに使ってください）`,
    );
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * set_image_tracking_config の入力で省かれた待ち時間・回る動き・タップの演出に、前の設定の値を残す（決定 86）。
 * ツールは設定を丸ごと置き換えるので、書き忘れると演出が検証を通ったまま黙って消えるため。
 * 部品は、数と同じ番号の種類が前と同じときだけ引き継ぐ（並びが変わると、どの部品の値か決められない）。
 * 消すときは delay 0・orbit "none"・features.tap の type "none" を書かせる。"none" は設定に無い値なので外す。
 * notice は残した項目を Claude に返す文（伝えないと、消したつもりの Claude が「消しました」と返し、プレビューには残る）
 */
export function keepOmittedEffects(
  previous: ImageTrackingConfig | null,
  input: Record<string, unknown>,
): { input: Record<string, unknown>; notice: string } {
  const kept: string[] = [];
  let next = input;
  if (Array.isArray(input.parts)) {
    const before = previous?.parts.length === input.parts.length ? previous.parts : [];
    const parts = input.parts.map((part: unknown, i) => {
      if (!isRecord(part)) return part;
      const { orbit, ...rest } = part;
      const out: Record<string, unknown> = orbit === 'none' ? rest : part;
      const old: { type: string; delay?: number; orbit?: string } | undefined = before[i];
      if (old === undefined || old.type !== part.type) return out;
      const carried: Record<string, unknown> = {};
      if (!('delay' in part) && old.delay !== undefined && old.delay > 0) {
        carried.delay = old.delay;
        kept.push(`parts.${i}.delay`);
      }
      if (!('orbit' in part) && old.orbit !== undefined) {
        carried.orbit = old.orbit;
        kept.push(`parts.${i}.orbit`);
      }
      return { ...out, ...carried };
    });
    const changed = parts.some((part, i) => part !== (input.parts as unknown[])[i]);
    if (changed) next = { ...next, parts };
  }
  const tap = previous?.features.tap;
  if (isRecord(input.features) && !('tap' in input.features) && tap && tap.type !== 'none') {
    next = { ...next, features: { ...input.features, tap } };
    kept.push('features.tap');
  }
  const notice =
    kept.length === 0
      ? ''
      : `${kept.join(' と ')} は書かれていなかったので、前の値を残しました。消すときは delay に 0、orbit に "none"、features.tap に { "type": "none" } を書いてください。`;
  return { input: next, notice };
}
