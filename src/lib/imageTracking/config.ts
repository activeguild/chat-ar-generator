import { z } from 'zod';
import {
  AMBIENT_SOUNDS,
  Ambient,
  Color,
  errorMap,
  FireworkColors,
  ImageFile,
  INFO_PHOTO_DESCRIPTION,
  Info,
  issueMessages,
  LpSchema,
  lpErrors,
  OBJECT_SHAPES,
  Position,
  TAP_SOUNDS,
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

export const APPEARS = ['instant', 'fade', 'pop', 'stand', 'drop', 'spin'] as const;
/** Claude に渡す parts[].appear の説明。zod の説明は Claude Code の経路、ツールの定義は API の経路で届く */
export const APPEAR_DESCRIPTION =
  '画像を見つけたときの出方。instant（すぐ）/ fade（ふわっと）/ pop（画像の面からぽんと弾んで）/ stand（画像に寝た姿から、飛び出す絵本のように起き上がる。tilt が 30 以上の部品か shape で使う。0 に近いと動きが見えず、ふわっと出る）/ drop（手前から画像の上へ落ちてきて、一度弾む。机に置いた画像では上から、壁の画像では見る人の側から来る）/ spin（画像の面と平行に 1 回転しながら大きくなる）';
export const MAX_PARTS = 20;
export const MAX_LINKS = 3;
export const MIN_SLIDES = 2;
export const MAX_SLIDES = 10;
export const MAX_DELAY = 10;
/** 部品の幅（かざす画像の幅に対する割合） */
export const PART_SIZE = { min: 0.05, max: 2 };
/** 中心の周りを回る速さ（R24）。1 周にかかる秒数は runtime/image-tracking.js が持つ */
export const ORBITS = ['slow', 'normal', 'fast'] as const;
/** 出た後の動き（part-motion.md）。幅と速さは runtime/part-appear.js が持つ */
export const PART_MOTIONS = ['still', 'float', 'bounce', 'sway', 'pulse'] as const;
/** Claude に渡す parts[].motion の説明。zod の説明は Claude Code の経路、ツールの定義は API の経路で届く */
export const PART_MOTION_DESCRIPTION =
  '出た後も続く動き（shape・image・text・link だけ。新しい部品での省略は動かない）。float（ふわふわ浮く。商品・雲・風船）/ bounce（弾む。元気なキャラクター・お祝い）/ sway（左右に揺れる。看板・ベル・旗）/ pulse（脈打つ。押してほしいボタン・ハート）/ still（動かない）。前に付けた動きは省くと残る。やめるときは still を書く。見てほしい 1〜3 個だけに付ける。画像に寝かせて（tilt 0）同じ高さに重ねる部品は、parts の後に書いたものが上に見えるので、写真の後に文字を書く。動く幅・速さは選べない';

/** Claude に渡す parts[].scratch の説明。zod の説明は Claude Code の経路、ツールの定義は API の経路で届く */
export const SCRATCH_DESCRIPTION =
  'こすって出す（image・text だけ。新しい部品での省略は隠さない）。true なら、部品の板の全体が「ここを指でこすってください」と書いた銀色の面で隠れて出て、指でこすった所から中身が見え、半分こすると全部出る（タップの演出と押したときの音があれば、そのとき 1 回出る）。クーポンの文字・特典・新商品の写真に向く。こすれない人のために、画面の下に「こすらずに見る」のボタンが自動で出る。当たり・はずれは作れない（全員に同じ中身が出る）。1〜3 個だけに付ける。前に付けたものは省くと残る。やめるときは false を書く';
export const TAP_TYPES = ['confetti', 'sparkle', 'hearts', 'stars'] as const;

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
  size: z.number().min(PART_SIZE.min).max(PART_SIZE.max),
  tilt: z.number().min(0).max(90),
  appear: z.enum(APPEARS).describe(APPEAR_DESCRIPTION),
  /** 動画が終わってから出す（動画の部品が 1 つあり、くり返さないときだけ） */
  afterVideo: z.boolean().optional(),
  /** 出るまでの待ち時間（秒）。見つけてから（動画の後に出す部品は動画が終わってから）数える。無ければ 0 */
  delay: z.number().min(0).max(MAX_DELAY).optional(),
};

/** かざす画像の中心の周りを回る（3D の形・画像・文字だけ）。無ければ回らない */
const orbit = { orbit: z.enum(ORBITS).optional() };

/** 出た後の動き（3D の形・画像・文字・リンクのボタンだけ） */
const motion = {
  motion: z.enum(PART_MOTIONS).optional().describe(PART_MOTION_DESCRIPTION),
};

/** 銀色の面で隠し、こすると出す（画像・文字だけ。part-scratch.md） */
const scratch = { scratch: z.boolean().optional().describe(SCRATCH_DESCRIPTION) };

/** Claude に渡す parts[].info の説明。zod の説明は Claude Code の経路、ツールの定義は API の経路で届く */
export const INFO_DESCRIPTION = `押すと出る説明（shape・image・text だけ。省略は付けない。前に付けた説明は、省くと残る。文・画像・形を変える部品には書き直す。やめるときは null を書く）。「＋」の印が付き、押すと画面の下に見出しと文が出る。説明のある部品が 2 つ以上なら「前へ」「次へ」で、parts に書いた順に読み進められる。heading は 1〜30 文字、text は 0〜200 文字。${INFO_PHOTO_DESCRIPTION}`;

const info = {
  /** null は「やめる」。書き出すときに項目ごと消す（src/lib/chat/partInfo.ts） */
  info: Info.nullable().optional().describe(INFO_DESCRIPTION),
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

const Part = z.discriminatedUnion('type', [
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
  z
    .object({
      type: z.literal('image'),
      file: ImageFile,
      ...placement,
      ...orbit,
      ...motion,
      ...scratch,
      ...info,
    })
    .strict(),
  z
    .object({
      type: z.literal('shape'),
      shape: z.enum(OBJECT_SHAPES),
      color: Color,
      spin: z.boolean(),
      ...placement,
      ...orbit,
      ...motion,
      ...info,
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
      ...motion,
      ...scratch,
      ...info,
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
      ...motion,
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

/** 画面を押したときに画像の上から降らせる粒（R25） */
const Tap = z.discriminatedUnion('type', [
  z.object({ type: z.literal('none') }).strict(),
  z.object({ type: z.enum(TAP_TYPES), colors: z.array(Color).min(1).max(3) }).strict(),
]);
export type Tap = z.infer<typeof Tap>;

export type ImageTrackingPart = z.infer<typeof Part>;

/** Claude に渡す target.showOnPc の説明。zod の説明は Claude Code の経路、ツールの定義は API の経路で届く */
export const SHOW_ON_PC_DESCRIPTION =
  'PC でこのページを開いた人に、かざす画像を PC の画面いっぱいに出すボタンを見せるか（新しく作るときの省略は false = 見せない。省くと前の値が残るので、やめるときは false を書く）。スマホを PC の画面にかざして試せる';

/** 画像を見つけた瞬間に、画像の面に出す光（docs/specs/image-tracking-found-light.md） */
export const FOUND_LIGHTS = ['none', 'frame', 'sweep', 'ripple'] as const;
export type FoundLight = (typeof FOUND_LIGHTS)[number];

/** Claude に渡す features.foundLight の説明。zod の説明は Claude Code の経路、ツールの定義は API の経路で届く */
export const FOUND_LIGHT_DESCRIPTION =
  '見つけたときの光。画像を見つけた瞬間に光が約 1.4 秒出て、その途中（0.7 秒後）から部品が出始める。none（光らせない）/ frame（縁を走る光。画像の縁を一周して縁全体が光る。ポスター・写真・カード）/ sweep（横切る光。光の帯が画像を斜めに横切る。商品のパッケージ・高級感・新発売）/ ripple（広がる輪。中心から光の輪が 3 つ広がる。イベント・音楽・水や魔法）。色は開始ボタンの色で決まり、選べない。省くと前の値が残る（消すときは none を書く）';

/** Claude に渡す features.pickUp の説明。zod の説明は Claude Code の経路、ツールの定義は API の経路で届く */
export const PART_PICK_UP_DESCRIPTION =
  '手に取って見る。true なら、押した 3D の形・画像（押すと出る説明（info）の無いもの）が画面の中央に大きく出て、なぞって回し、2 本の指で大きくでき、もう一度押すと戻る。スマホをかざす画像から外しても見ていられる。文字・動画・解説カード・キャラクター・リンク・ページ送りは手に取れない。新しく作るときの省略は false。省くと前の値が残るので、やめるときは false を書く';

/** Claude に渡す features.tapSound の説明。zod の説明は Claude Code の経路、ツールの定義は API の経路で届く */
export const PART_TAP_SOUND_DESCRIPTION =
  '押したときの音。画像が見えている間に画面を押すと 1 回鳴る（リンクのボタン・ページ送りの矢印では鳴らない）。none（鳴らさない）/ pop（ポン。子ども向け・ポップな体験）/ bell（ベル。お祝い・クリスマス）/ sparkle（キラキラ。宝石・星・魔法）/ water（水のしずく。海・水辺）/ drum（太鼓。祭り・和の体験）/ koto（琴。和の体験・お正月）/ coin（ゲームのコイン。くじ・キャンペーン）。高さは押すたびに自動で変わり（太鼓は同じ高さ）、選べない。省くと前の値が残る（消すときは none を書く）';

/** Claude に渡す features.ambientSound の説明。zod の説明は Claude Code の経路、ツールの定義は API の経路で届く */
export const PART_AMBIENT_SOUND_DESCRIPTION =
  '環境音。画像が見えている間だけ、かざす画像の絵に合う音を小さく流す。none（流さない）/ waves（波。海・港）/ rain（雨）/ wind（風。草原・山・雪景色）/ birds（小鳥。森・庭・花）/ insects（虫の声。夏や秋の夜）/ underwater（水の中。泡の音）/ stream（川のせせらぎ。渓流・和の庭・温泉）/ fire（たき火。暖炉・キャンプ）/ cicadas（セミの声。夏の昼）/ windchime（風鈴。夏の涼しさ）。この製品のために作った短い曲（絵の場面ではなく題材に合わせて選ぶ）は musicbox（オルゴール。誕生日・記念日・思い出・子ども向け）/ matsuri（お祭りの太鼓。夏祭り・縁日・和の催し）/ sleigh（冬の鈴。クリスマス・冬のセール）。曲名のある曲・歌・音声ファイルは流せない。動画・声が流れている間は自動で小さくなる。流すときは ui.sound も top か bottom にして、体験する人が消せるようにする。省くと前の値が残る（消すときは none を書く）';

export const ImageTrackingConfigSchema = z
  .object({
    arType: z.literal('imageTracking'),
    preset: z.enum(IMAGE_TRACKING_PRESET_IDS),
    title: z.string().min(1).max(40),
    description: z.string().max(200),
    /** かざす画像（「かざす画像」のカードから送った画像だけ。checkImageTrackingAssets で確かめる） */
    target: z
      .object({
        file: ImageFile,
        showOnPc: z.boolean().optional().describe(SHOW_ON_PC_DESCRIPTION),
      })
      .strict(),
    parts: z.array(Part).min(1).max(MAX_PARTS),
    features: z
      .object({
        fireworks: z.boolean(),
        fireworkColors: FireworkColors,
        foundLight: z.enum(FOUND_LIGHTS).optional().describe(FOUND_LIGHT_DESCRIPTION),
        ambient: Ambient,
        tap: Tap.optional(),
        pickUp: z.boolean().optional().describe(PART_PICK_UP_DESCRIPTION),
        tapSound: z.enum(TAP_SOUNDS).optional().describe(PART_TAP_SOUND_DESCRIPTION),
        ambientSound: z.enum(AMBIENT_SOUNDS).optional().describe(PART_AMBIENT_SOUND_DESCRIPTION),
      })
      .strict(),
    lp: LpSchema,
    ui: z.object({ sound: Position }).strict(),
  })
  .strict();

export type ImageTrackingConfig = z.infer<typeof ImageTrackingConfigSchema>;

/** 押すと出る説明のある部品があるか（part-tap-info.md） */
export function hasPartInfo({ parts }: ImageTrackingConfig): boolean {
  return parts.some((part) => 'info' in part && part.info != null);
}

/** こすって出す部品があるか（part-scratch.md） */
export const hasScratch = ({ parts }: ImageTrackingConfig): boolean =>
  parts.some((part) => 'scratch' in part && part.scratch === true);

type Features = ImageTrackingConfig['features'];

/** 押したときの音が鳴るか（docs/specs/image-tracking-tap-sound.md） */
export const playsPartTapSound = ({ tapSound }: Features): boolean =>
  tapSound !== undefined && tapSound !== 'none';

/** 環境音が流れるか（docs/specs/image-tracking-ambient-sound.md） */
export const playsPartAmbientSound = ({ ambientSound }: Features): boolean =>
  ambientSound !== undefined && ambientSound !== 'none';

/** 部品のほかに、音の出る機能があるか（押したときの音・環境音） */
export const hasFeatureSound = (features: Features): boolean =>
  playsPartTapSound(features) || playsPartAmbientSound(features);

/** 押すと手に取れる部品か（説明のある物は、押すと説明が出る。part-pick-up.md の R2・R6） */
export const canPickUp = (part: ImageTrackingPart): boolean =>
  (part.type === 'shape' || part.type === 'image') && part.info == null;

export type ImageTrackingParseResult =
  { ok: true; config: ImageTrackingConfig } | { ok: false; errors: string[] };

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
function crossCheck(config: ImageTrackingConfig, kept: Features | null): string[] {
  const errors: string[] = [...lpErrors(config.lp)];
  if (config.lp.background.type === 'turningPanorama') {
    errors.push(
      'lp.background.type: turningPanorama は 360 度 AR だけで使えます。画像トラッキングでは blurredPanorama（かざす画像をぼかして敷く）など、ほかの背景にしてください',
    );
  }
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
  const tapSound = config.features.tapSound ?? kept?.tapSound;
  const ambientSound = config.features.ambientSound ?? kept?.ambientSound;
  if (
    config.ui.sound !== 'none' &&
    !hasSound(config) &&
    !hasFeatureSound({ ...config.features, tapSound, ambientSound })
  ) {
    errors.push(
      'ui.sound: 音のボタンは、動画か声のある部品か、押したときの音（features.tapSound）か、環境音（features.ambientSound）があるときだけ出せます',
    );
  }
  return errors;
}

/** kept は、Claude が省いた項目に引き継ぐ前の値（音のボタンは、引き継いだ後の設定で確かめる） */
export function parseImageTrackingConfig(
  value: unknown,
  kept: Features | null = null,
): ImageTrackingParseResult {
  const result = ImageTrackingConfigSchema.safeParse(value, { errorMap });
  if (!result.success) {
    // かざす画像は AR の要なので、汎用の「必須です」ではなく何をすればよいかを返す
    const errors = issueMessages(result.error).map((m) =>
      m === 'target: 必須です' ? 'target: かざす画像を 1 枚指定してください' : m,
    );
    return { ok: false, errors };
  }
  const errors = crossCheck(result.data, kept);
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
