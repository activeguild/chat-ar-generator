import { type ZodErrorMap, ZodIssueCode, z } from 'zod';
import { MAX_TURN } from './front.ts';
import { panoramaFile, SCENE_IDS, type SceneId } from './scenes.ts';

export const OBJECT_SHAPES = [
  'torusKnot',
  'icosahedron',
  'octahedron',
  'torus',
  'dodecahedron',
  'cone',
  'box',
  'sphere',
  'tetrahedron',
  // 平たい形（板を押し出したもの）。360 度では表を体験する人に向けて置く（runtime/shapes.js）
  'heart',
  'star',
  'crescent',
  'gem',
  'coin',
  'flower',
  'arrow',
  'fish',
  'bird',
  // 上下のある立体（自転は縦の軸だけ。runtime/shapes.js）
  'balloon',
  'gift',
  'christmasTree',
  'daruma',
  'cake',
  'treasureChest',
  'snowman',
  'trophy',
  'house',
  'car',
] as const;

/** 色の形（#RRGGBB） */
export const HEX_COLOR = /^#[0-9A-Fa-f]{6}$/;
export const Color = z.string().regex(HEX_COLOR, '#RRGGBB の形にしてください');

/** オブジェクトが体験する人の周りを回る速さ。1 周の秒数は runtime/ar360.js の ORBIT_SECONDS */
export const OBJECT_ORBITS = ['slow', 'normal', 'fast'] as const;

/** オブジェクトの揺れ方（docs/specs/ar360-object-motion.md）。float がいままでの浮き沈みで、省略と同じ */
export const OBJECT_MOTIONS = ['float', 'bounce', 'sway', 'pulse', 'still'] as const;

/** アップロードした画像の名前。生成ページのフォルダ内のファイルだけを指す（パスや URL を書かせない） */
export const IMAGE_FILE = /^image-[1-9][0-9]*\.(jpg|png)$/;

export const ImageFile = z
  .string()
  .regex(IMAGE_FILE, 'アップロードした画像の名前（例 image-1.jpg）にしてください');

/** 物を押すと画面の下に出る説明（docs/specs/ar360-tap-info.md。画像トラッキングの部品は part-tap-info.md） */
export const Info = z
  .object({
    heading: z.string().min(1).max(30),
    text: z.string().max(200),
    /** 見出しと文の間に出す写真（docs/specs/info-photo.md）。空の文字は「やめる」で、書き出すときに項目ごと消す（src/lib/chat/infoPhoto.ts） */
    photo: z
      .string()
      .refine((file) => file === '' || IMAGE_FILE.test(file), {
        message:
          'アップロードした画像の名前（例 image-1.jpg）か、写真をやめるなら空の文字にしてください',
      })
      .optional(),
  })
  .strict();
export type Info = z.infer<typeof Info>;

/** Claude に渡す info.photo の説明。押すと出る説明の説明文（360 度・画像トラッキング）の終わりに付ける */
export const INFO_PHOTO_DESCRIPTION =
  'photo は、見出しと文の間に出す写真（アップロードした画像の名前。省略可。LP の画像と同じ 5 MB 以下・4096×4096 画素以下）。見出しが同じなら、省いても前の写真が残る。やめるときは空の文字を書く';

/** Claude に渡す objects[].info の説明。zod の説明は Claude Code の経路、ツールの定義は API の経路で届く */
export const OBJECT_INFO_DESCRIPTION = `押すと出る説明（省略は付けない。前に付けた説明は、ラベルが同じなら省いても残る。やめるときは null を書く）。「＋」の印が付き、押すと画面の下に見出しと文が出る。説明のある物が 2 つ以上なら「前へ」「次へ」で、objects に書いた順に読み進められる。見つけるゲームが ON なら、見つけたとき（はずれは押したとき）に出て、「＋」はその後に付く（「前へ」「次へ」は出ない）。heading は 1〜30 文字、text は 0〜200 文字。${INFO_PHOTO_DESCRIPTION}`;

/** 背景の画像の、正面にする向き。中央から右へ何度か（docs/specs/background-front.md） */
const BackgroundTurn = z.number().int().min(-MAX_TURN).max(MAX_TURN).optional();
/** 用意した 360 度画像の背景（docs/specs/scene-background.md） */
const SceneBackground = z
  .object({ type: z.literal('scene'), scene: z.enum(SCENE_IDS), turn: BackgroundTurn })
  .strict();

const ImageBackground = z
  .object({ type: z.literal('image'), file: ImageFile, turn: BackgroundTurn })
  .strict();

export const Position = z.enum(['none', 'top', 'bottom']);

const Layout = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ring'), distance: z.number().min(1).max(20) }).strict(),
  z
    .object({
      type: z.literal('arc'),
      distance: z.number().min(1).max(20),
      width: z.number().min(30).max(330),
    })
    .strict(),
  z.object({ type: z.literal('front'), distance: z.number().min(1).max(20) }).strict(),
  z
    .object({
      type: z.literal('scatter'),
      distance: z.number().min(1).max(20),
      seed: z.number().int().min(0).max(999999),
    })
    .strict(),
  z.object({ type: z.literal('spiral'), distance: z.number().min(1).max(20) }).strict(),
  z.object({ type: z.literal('manual') }).strict(),
]);

/** 並べ方の型 */
export const LAYOUT_TYPES = Layout.options.map((option) => option.shape.type.value);

/** 花火の色の数の上限（docs/specs/firework-colors.md） */
export const MAX_FIREWORK_COLORS = 3;

/** Claude に渡す features.fireworkColors の説明。360 度と画像トラッキングで同じ */
export const FIREWORK_COLORS_DESCRIPTION =
  '花火の色（#RRGGBB を 1〜3 色）。1 発が 1 色で、書いた順に 1 発ずつ入れ替わる（ハート・しだれもこの色になる）。会社・チーム・推しの色や、紅白など、色を決めたいときだけ書く。書かなければ 7 色（ハートは赤、しだれは金）。黒・紺などの暗い色は夜の景色で、白は明るい景色や白い画像の上で見えにくい。fireworks が true のときだけ効く。省くと前の値が残る（7 色に戻すときは [] を書く）';

export const FireworkColors = z
  .array(Color)
  .max(MAX_FIREWORK_COLORS)
  .optional()
  .describe(FIREWORK_COLORS_DESCRIPTION);

type FireworkFeatures = { fireworks: boolean; fireworkColors?: string[] };

/** 花火の色を省いた書き出しに引き継ぐ、前の色。書いてある・前も 7 色なら undefined */
export function carriedFireworkColors(
  previous: FireworkFeatures | null,
  next: FireworkFeatures,
): string[] | undefined {
  const colors = previous?.fireworkColors ?? [];
  return next.fireworkColors === undefined && colors.length > 0 ? colors : undefined;
}

export const FIREWORK_COLORS_RESET =
  '花火の色を 7 色に戻すときは features.fireworkColors に [] を書いてください。';

/** 花火の設定が Claude に伝わる形（引き継いだことを伝える文の、項目の名前と値） */
export const fireworkColorsEntry = (colors: string[]) =>
  `features.fireworkColors（${colors.join(', ')}）`;

/** Claude に渡す turningPanorama の説明。zod の説明は Claude Code の経路、ツールの定義は API の経路で届く */
export const TURNING_PANORAMA_DESCRIPTION =
  '360 度 AR だけ。体験の 360 度背景を、ぼかさずにゆっくり回して見せ、dim で暗くする。dim は必須で、0.5 くらいが読みやすい。文字の色は白などの明るい色にする。景色が見どころの体験や、開いた人の目を引きたい LP に合う';

const LpBackground = z.discriminatedUnion('type', [
  z.object({ type: z.literal('solid'), color: Color }).strict(),
  z.object({ type: z.literal('gradient'), from: Color, to: Color }).strict(),
  z.object({ type: z.literal('blurredPanorama') }).strict(),
  // 360 度だけ（docs/specs/lp-turning-scenery.md。画像トラッキングは config.ts の crossCheck が断る）
  z
    .object({ type: z.literal('turningPanorama'), dim: z.number().min(0).max(0.8) })
    .strict()
    .describe(TURNING_PANORAMA_DESCRIPTION),
  z.object({ type: z.literal('image'), file: ImageFile, dim: z.number().min(0).max(0.8) }).strict(),
]);

const Size = z.enum(['small', 'medium', 'large']);

/** よくある質問の組の上限 */
export const MAX_FAQ = 6;
/** 開催概要の行の上限 */
export const MAX_OVERVIEW = 8;
/** 流れの手順の下限と上限 */
export const MIN_STEPS = 2;
export const MAX_STEPS = 6;
/** 流れの手順に付けられる絵（docs/specs/lp-step-icons.md） */
export const STEP_ICONS = [
  'phone',
  'scan',
  'camera',
  'search',
  'store',
  'pin',
  'ticket',
  'gift',
  'stamp',
  'pencil',
  'mail',
  'calendar',
  'bag',
  'share',
  'check',
] as const;
/** 写真の並びの枚数の下限と上限 */
export const MIN_PHOTOS = 2;
export const MAX_PHOTOS = 8;

/** 見比べる写真の枠の形（docs/specs/lp-compare.md） */
export const COMPARE_SHAPES = ['wide', 'square', 'tall'] as const;

/** 紹介の一覧の組の数の上限（docs/specs/lp-lineup.md） */
export const MAX_LINEUP = 6;

/** 数字の組の数の上限（docs/specs/lp-stats.md） */
export const MAX_STATS = 4;

/** お客様の声の数の上限（docs/specs/lp-voices.md） */
export const MAX_VOICES = 4;

/** 予定表の予定の数の下限と上限（docs/specs/lp-schedule.md） */
export const MIN_PLANS = 2;
export const MAX_PLANS = 10;

/** ロゴの並びの数の下限と上限（docs/specs/lp-logos.md） */
export const MIN_LOGOS = 2;
export const MAX_LOGOS = 8;

/** 紹介の一覧の印の見た目（docs/specs/lp-lineup-badge.md） */
export const BADGE_LOOKS = ['filled', 'line'] as const;

/** お知らせの枠の見た目（docs/specs/lp-callout.md の R2） */
export const CALLOUT_LOOKS = ['line', 'coupon', 'filled'] as const;

/** 日本時間の日時（分まで）。日時の入力欄（datetime-local）の値と同じ形 */
const JstDateTime = z.string().refine((at) => {
  // 無い日（2/29 など）を Date は次の月に繰り越すので、元の文字に戻るかで確かめる
  const date = new Date(`${at}:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString() === `${at}:00.000Z`;
}, '日時を入れてください（日本時間の 2026-12-31T18:00 の形で、実在する日時）');

const LpBlock = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('image'),
      file: ImageFile,
      width: z.enum(['small', 'medium', 'full']),
      rounded: z.boolean(),
      alt: z.string().max(60),
    })
    .strict(),
  z.object({ type: z.literal('logo'), file: ImageFile, alt: z.string().max(60) }).strict(),
  z.object({ type: z.literal('heading'), text: z.string().min(1).max(40), size: Size }).strict(),
  z.object({ type: z.literal('text'), text: z.string().min(1).max(300) }).strict(),
  z
    .object({ type: z.literal('list'), items: z.array(z.string().min(1).max(60)).min(1).max(6) })
    .strict(),
  z.object({ type: z.literal('button'), text: z.string().min(1).max(20) }).strict(),
  z.object({ type: z.literal('howTo') }).strict(),
  z.object({ type: z.literal('spacer'), size: Size }).strict(),
  z.object({ type: z.literal('note'), text: z.string().min(1).max(200) }).strict(),
  z.object({ type: z.literal('divider') }).strict(),
  // ページの URL を送るボタン（docs/specs/lp-share-button.md）
  z.object({ type: z.literal('share'), text: z.string().min(1).max(20) }).strict(),
  // よくある質問。押すと答えが開く（docs/specs/lp-faq.md）
  z
    .object({
      type: z.literal('faq'),
      questions: z
        .array(
          z
            .object({ question: z.string().min(1).max(60), answer: z.string().min(1).max(200) })
            .strict(),
        )
        .min(1)
        .max(MAX_FAQ),
    })
    .strict(),
  // 開催概要。期間・場所などを、項目と内容の表で見せる（docs/specs/lp-overview.md）
  z
    .object({
      type: z.literal('overview'),
      rows: z
        .array(
          z
            .object({ label: z.string().min(1).max(12), value: z.string().min(1).max(100) })
            .strict(),
        )
        .min(1)
        .max(MAX_OVERVIEW),
    })
    .strict(),
  // 流れ。応募・参加などの手順を、番号つきで順に見せる（docs/specs/lp-steps.md）
  z
    .object({
      type: z.literal('steps'),
      steps: z
        .array(
          z
            .object({
              title: z.string().min(1).max(20),
              detail: z.string().max(100),
              // 番号の丸に入れる絵。省くか none なら番号（docs/specs/lp-step-icons.md）
              icon: z.enum([...STEP_ICONS, 'none']).optional(),
            })
            .strict(),
        )
        .min(MIN_STEPS)
        .max(MAX_STEPS),
    })
    .strict(),
  // 写真の並び。横になぞってめくる（docs/specs/lp-photos.md）
  z
    .object({
      type: z.literal('photos'),
      photos: z
        .array(z.object({ file: ImageFile, caption: z.string().max(40) }).strict())
        .min(MIN_PHOTOS)
        .max(MAX_PHOTOS),
    })
    .strict(),
  // カウントダウン。日時までの残りを見せ、過ぎたら done の文に替わる（docs/specs/lp-countdown.md）
  z
    .object({
      type: z.literal('countdown'),
      label: z.string().min(1).max(20),
      at: JstDateTime,
      done: z.string().min(1).max(40),
    })
    .strict(),
  // お知らせの枠。特典などの一言を囲んで目立たせる（docs/specs/lp-callout.md）
  z
    .object({
      type: z.literal('callout'),
      title: z.string().min(1).max(20),
      text: z.string().max(100),
      look: z.enum(CALLOUT_LOOKS),
    })
    .strict(),
  // 紹介の一覧。商品・メニュー・景品・出演者を、写真・名前・値段などの組で並べる（docs/specs/lp-lineup.md）
  z
    .object({
      type: z.literal('lineup'),
      entries: z
        .array(
          z
            .object({
              // 写真が無ければ空の文字。省けるようにすると、会話で書き出し直したときの書き忘れで写真が黙って消える
              file: z.string().refine((file) => file === '' || IMAGE_FILE.test(file), {
                message:
                  'アップロードした画像の名前（例 image-1.jpg）か、写真が無ければ空の文字にしてください',
              }),
              name: z.string().min(1).max(30),
              sub: z.string().max(30),
              detail: z.string().max(100),
              // 「数量限定」などの印。省くか null なら印なし（docs/specs/lp-lineup-badge.md）
              badge: z
                .object({ text: z.string().min(1).max(10), look: z.enum(BADGE_LOOKS) })
                .strict()
                .nullable()
                .optional(),
            })
            .strict(),
        )
        .min(1)
        .max(MAX_LINEUP),
    })
    .strict(),
  // 数字。来場者数・創業からの年数などを、大きく並べる（docs/specs/lp-stats.md）
  z
    .object({
      type: z.literal('stats'),
      figures: z
        .array(
          z.object({ value: z.string().min(1).max(10), label: z.string().min(1).max(16) }).strict(),
        )
        .min(1)
        .max(MAX_STATS),
    })
    .strict(),
  // 見比べる写真。2 枚を重ね、境目を動かして見比べる（docs/specs/lp-compare.md）
  z
    .object({
      type: z.literal('compare'),
      before: ImageFile,
      beforeLabel: z.string().max(10),
      after: ImageFile,
      afterLabel: z.string().max(10),
      shape: z.enum(COMPARE_SHAPES),
      caption: z.string().max(40),
    })
    .strict(),
  // お客様の声。使った人・来た人の感想を、引用の形で並べる（docs/specs/lp-voices.md）
  z
    .object({
      type: z.literal('voices'),
      voices: z
        .array(z.object({ text: z.string().min(1).max(120), by: z.string().max(20) }).strict())
        .min(1)
        .max(MAX_VOICES),
    })
    .strict(),
  // ロゴの並び。協賛・取扱ブランドなどのロゴを、切らずに格子に並べる（docs/specs/lp-logos.md）
  z
    .object({
      type: z.literal('logos'),
      title: z.string().max(20),
      logos: z
        .array(z.object({ file: ImageFile, name: z.string().max(30) }).strict())
        .min(MIN_LOGOS)
        .max(MAX_LOGOS),
      plate: z.boolean(),
    })
    .strict(),
  // 予定表。時刻や日付と予定を、順に線でつないで見せる（docs/specs/lp-schedule.md）
  z
    .object({
      type: z.literal('schedule'),
      plans: z
        .array(
          z
            .object({
              time: z.string().min(1).max(20),
              title: z.string().min(1).max(30),
              detail: z.string().max(100),
            })
            .strict(),
        )
        .min(MIN_PLANS)
        .max(MAX_PLANS),
    })
    .strict(),
]);

export type LpBlock = z.infer<typeof LpBlock>;
export type StepIcon = (typeof STEP_ICONS)[number];

/** プリセット（設定一式の出発点。R24）。中身は presets.ts */
export const PRESET_IDS = [
  'showcase',
  'treasureHunt',
  'seasonal',
  'celebration',
  'skyFireworks',
] as const;
export type PresetId = (typeof PRESET_IDS)[number];

/** 周囲の演出（パーティクル。R25） */
export const AMBIENT_TYPES = [
  'snow',
  'petals',
  'confetti',
  'sparkle',
  'bubbles',
  'hearts',
  'leaves',
  'notes',
  'stars',
  'rain',
  'lanterns',
  'butterflies',
  'fireflies',
  'shootingStars',
  'rosePetals',
  'feathers',
  'balloons',
] as const;
export const AMBIENT_AMOUNTS = ['few', 'normal', 'many'] as const;

export const Ambient = z.discriminatedUnion('type', [
  z.object({ type: z.literal('none') }).strict(),
  z
    .object({
      type: z.enum(AMBIENT_TYPES),
      colors: z.array(Color).min(1).max(3),
      amount: z.enum(AMBIENT_AMOUNTS),
    })
    .strict(),
]);

export type Ambient = z.infer<typeof Ambient>;

/** 1 行で出す文字。空は「出さない」。空白だけだと、文字の無い帯・枠になる */
const singleLine = (max: number) =>
  z
    .string()
    .max(max)
    .regex(/^(?!\s+$)[^\r\n\u2028\u2029]*$/, '改行の入った文字・空白だけの文字は使えません');

/**
 * 目に見える文字と普通の空白だけか。見えない文字は種類が多く、断るほうを並べると漏れるので、通すほうを並べる。
 * 字の形を選ぶ文字（U+FE0F など）は、数字の絵文字・絵文字・漢字に付いたときだけ通す
 * （スマホの絵文字キーボードは、⭐ のようにもともと色つきの絵文字にも U+FE0F を付けるので、断ると打ち直しても直せない）。
 * 改行は singleLine が断る。
 * 1 文字が 2 つの枝に当たると、長い文字を断るときに終わらなくなるので、枝は重ならないようにしておく
 */
const VISIBLE_ONLY =
  /^(?:(?![\p{Default_Ignorable_Code_Point}\u2800\uFFFC\u1100-\u11FF])[\p{L}\p{M}\p{N}\p{P}\p{S}]|[ \u3000\r\n\u2028\u2029]|(?<=[0-9#*])\uFE0F(?=\u20E3)|(?<=(?!\p{ASCII})\p{Emoji})[\uFE0E\uFE0F]|(?<=\p{Script=Han})[\u{E0100}-\u{E01EF}])*$/u;

/** コピーして使うコード。見た目と違う文字が入っていると、作った人は気づけないまま、使う先で断られる */
const Code = singleLine(20).refine(
  (code) => VISIBLE_ONLY.test(code),
  '目に見えない文字や特殊な空白が入っています。貼り付けずに、キーボードで打ち直してください',
);

/** 見つけるゲームで全部見つけたときに出すメッセージ（R27）。周囲の演出と同じく「なし」を明示できる形にする（決定 164） */
export const Completion = z.discriminatedUnion('type', [
  z.object({ type: z.literal('none') }).strict(),
  z
    .object({
      type: z.literal('message'),
      heading: z.string().min(1).max(20),
      text: z.string().max(120),
      /** クーポンコード・合言葉（docs/specs/find-game-clear-code.md） */
      code: Code.optional(),
      /** コードを銀色の面で隠し、こすると出す（docs/specs/find-game-scratch-code.md） */
      codeScratch: z.boolean().optional(),
    })
    .strict(),
]);

/** 撮った写真の飾り枠（docs/specs/photo-frame.md） */
export const PHOTO_FRAMES = [
  'none',
  'white',
  'instant',
  'color',
  'confetti',
  'gold',
  'sakura',
  'snow',
  'hearts',
  'stars',
  'maple',
  'halloween',
  'seigaiha',
  'balloons',
] as const;

/** オブジェクトを押したときに弾ける粒（docs/specs/ar360-tap-burst.md・ar360-tap-petals-notes.md） */
export const TAP_BURSTS = [
  'none',
  'confetti',
  'sparkle',
  'hearts',
  'stars',
  'petals',
  'notes',
] as const;

/** 体験を始めたときの、オブジェクトの登場のしかた（docs/specs/ar360-entrance-style.md） */
export const ENTRANCES = ['pop', 'drop', 'rise', 'spin', 'none'] as const;

/** 体験の間、流し続ける音（docs/specs/ar360-ambient-sound.md） */
export const AMBIENT_SOUNDS = [
  'none',
  'waves',
  'rain',
  'wind',
  'birds',
  'insects',
  'underwater',
  'stream',
  'fire',
  'cicadas',
  'windchime',
  'musicbox',
  'matsuri',
  'sleigh',
] as const;
export type AmbientSound = (typeof AMBIENT_SOUNDS)[number];

/** 環境音のうち、景色の音ではなく曲（docs/specs/ambient-music.md） */
const TUNES: readonly (AmbientSound | undefined)[] = ['musicbox', 'matsuri', 'sleigh'];

/** 使い方に書く、流れる音の名前 */
export function ambientSoundWord(sound: AmbientSound | undefined): string {
  return TUNES.includes(sound) ? '曲' : '景色の音';
}

/** オブジェクトを押したときに鳴る音（docs/specs/ar360-tap-sound.md） */
export const TAP_SOUNDS = [
  'none',
  'pop',
  'bell',
  'sparkle',
  'water',
  'drum',
  'koto',
  'coin',
] as const;
export type TapSound = (typeof TAP_SOUNDS)[number];

/** 見つけるゲームで全部見つけたときに鳴る音（docs/specs/find-game-clear-sound.md） */
export const CLEAR_SOUNDS = ['none', 'fanfare', 'chime', 'taiko'] as const;
export type ClearSound = (typeof CLEAR_SOUNDS)[number];

export type Completion = z.infer<typeof Completion>;

/** 始めの景色の後に、めぐれる景色の数の上限（docs/specs/scene-tour.md） */
export const MAX_TOUR_SCENES = 3;

/** LP の部品の現れ方。none = 動かさない、fade = ふわっと、rise = 下から浮かび上がる */
export const LP_ENTRANCES = ['none', 'fade', 'rise'] as const;

/** LP の背景に敷く模様（docs/specs/lp-pattern.md）。形は runtime/ar360.css の .lp-pattern-* */
export const LP_PATTERNS = [
  'none',
  'dots',
  'stripes',
  'check',
  'waves',
  'asanoha',
  'stars',
  'hearts',
  'confetti',
] as const;

/** 開始ボタンの動き（docs/specs/lp-button-motion.md）。見た目は runtime/ar360.css の .lp-go-* */
export const LP_BUTTON_MOTIONS = ['none', 'ripple', 'shine'] as const;

/** 見出しの飾り（docs/specs/lp-heading-mark.md）。見た目は runtime/ar360.css の .lp-hm-* */
export const LP_HEADING_MARKS = ['none', 'marker', 'underline', 'rays'] as const;

/** LP（開始画面）。AR の種類に依らない形（360 度と画像トラッキングで同じ） */
export const LpSchema = z
  .object({
    align: z.enum(['left', 'center']),
    verticalPosition: z.enum(['top', 'center', 'bottom']),
    background: LpBackground,
    textColor: Color,
    buttonColor: Color,
    buttonTextColor: Color,
    font: z.enum(['gothic', 'mincho', 'rounded']),
    buttonRadius: z.enum(['square', 'rounded', 'pill']),
    // 部品の現れ方（docs/specs/lp-entrance.md）。この項目より前に作った設定には無く、動かさないとみなす
    entrance: z.enum(LP_ENTRANCES).optional(),
    // この項目より前に作った設定には無く、模様なしとみなす
    pattern: z.enum(LP_PATTERNS).optional(),
    // この項目より前に作った設定には無く、動かさないとみなす
    buttonMotion: z.enum(LP_BUTTON_MOTIONS).optional(),
    // この項目より前に作った設定には無く、飾りなしとみなす
    headingMark: z.enum(LP_HEADING_MARKS).optional(),
    blocks: z.array(LpBlock).min(1).max(12),
  })
  .strict();

export type Lp = z.infer<typeof LpSchema>;

/** 流れの手順の絵。付けないときは null */
export function stepIcon({ icon }: { icon?: StepIcon | 'none' }): StepIcon | null {
  return icon === undefined || icon === 'none' ? null : icon;
}

/** 部品が現れる動きを付けた LP か（設定に無いのは「動かさない」と同じ） */
export function lpMoves({ entrance }: Lp): boolean {
  return entrance !== undefined && entrance !== 'none';
}

/** 開始ボタンの動き。動かさないときは null */
export function goMotion({
  buttonMotion,
}: Lp): Exclude<Lp['buttonMotion'], 'none' | undefined> | null {
  return buttonMotion === undefined || buttonMotion === 'none' ? null : buttonMotion;
}

/** クリアのカードにも出す LP の共有ボタン（docs/specs/find-game-clear-share.md）。出さないときは undefined */
export function clearShare({ features, lp }: Ar360Config) {
  if (!features.findGame || features.completion?.type !== 'message') return undefined;
  return lp.blocks.find((block) => block.type === 'share');
}

/** 見出しに付ける飾り。付けないときは null */
export function shownHeadingMark({
  headingMark,
}: Lp): Exclude<Lp['headingMark'], 'none' | undefined> | null {
  return headingMark === undefined || headingMark === 'none' ? null : headingMark;
}

/** 模様を敷ける背景か。画像・ぼかしの上では、絵も文も見にくくなるので敷かない */
export function takesLpPattern({ background }: Lp): boolean {
  return background.type === 'solid' || background.type === 'gradient';
}

/** LP に出す模様。出さないときは null */
export function shownLpPattern(lp: Lp): Exclude<Lp['pattern'], 'none' | undefined> | null {
  const { pattern } = lp;
  return pattern === undefined || pattern === 'none' || !takesLpPattern(lp) ? null : pattern;
}

/** 置いた物の大きさ（倍）の下限と上限 */
export const OBJECT_SCALE = { min: 0.2, max: 3 };

export const Ar360ConfigSchema = z
  .object({
    // AR の種類（画像トラッキングと見分ける）。この項目より前に作った設定には無く、360 度とみなす
    arType: z.literal('ar360').optional(),
    preset: z.enum(PRESET_IDS).optional(),
    title: z.string().min(1).max(40),
    description: z.string().max(200),
    background: z.discriminatedUnion('type', [SceneBackground, ImageBackground]),
    objects: z
      .array(
        z
          .object({
            shape: z.enum(OBJECT_SHAPES),
            color: Color,
            label: z.string().max(12),
            scale: z.number().min(OBJECT_SCALE.min).max(OBJECT_SCALE.max).optional(),
            height: z.number().min(-2).max(5).optional(),
            azimuth: z.number().min(0).lt(360).optional(),
            distance: z.number().min(1).max(20).optional(),
            rotation: z
              .object({
                x: z.number().min(-180).max(180),
                y: z.number().min(-180).max(180),
                z: z.number().min(-180).max(180),
              })
              .strict()
              .optional(),
            spin: z.boolean().optional(),
            // 光らせる（発光と光の輪）。この項目より前に作った設定には無く、光らせないとみなす
            glow: z.boolean().optional(),
            orbit: z.enum(OBJECT_ORBITS).optional(),
            // この項目より前に作った設定には無く、ふわふわ浮く（float）とみなす
            motion: z.enum(OBJECT_MOTIONS).optional(),
            // 見つけるゲームのはずれ（docs/specs/find-game-decoy.md）。無ければ探す物とみなす
            decoy: z.boolean().optional(),
            // null は「やめる」。書き出すときに項目ごと消す（src/lib/chat/objectInfo.ts）
            info: Info.nullable().optional().describe(OBJECT_INFO_DESCRIPTION),
          })
          .strict(),
      )
      .min(1)
      .max(12),
    layout: Layout,
    features: z
      .object({
        findGame: z.boolean(),
        spatialAudio: z.boolean(),
        fireworks: z.boolean(),
        // この項目より前に作った設定には無く、7 色とみなす
        fireworkColors: FireworkColors,
        walking: z.boolean(),
        ambient: Ambient.optional(),
        // この項目より前に作った設定には無く、出さない（いままでの 3 秒の表示）とみなす
        completion: Completion.optional(),
        // この項目より前に作った設定には無く、出さないとみなす
        tap: z.enum(TAP_BURSTS).optional(),
        // この項目より前に作った設定には無く、ふくらむ（pop）とみなす
        entrance: z.enum(ENTRANCES).optional(),
        // 見つけるゲームで、書いた順にしか見つからない（docs/specs/find-game-order.md）。無ければどの順でもよい
        findOrder: z.boolean().optional(),
        // 見つけるゲームで、見つけるまで名前を隠す（docs/specs/find-game-hidden-names.md）。無ければ始めから見せる
        hideNames: z.boolean().optional(),
        // 見つけるゲームで、しばらく見つからないとき、残りの物の向きを知らせる（docs/specs/find-game-hint.md）。無ければ知らせない
        findHint: z.boolean().optional(),
        // 見つけるゲームで、全部見つけたときに替わる景色（docs/specs/find-game-clear-scene.md）。無ければ変えない
        clearScene: z.enum(['none', ...SCENE_IDS]).optional(),
        // 体験する人が順に移れる、始めの景色（background）の次からの景色（docs/specs/scene-tour.md）。無ければ移れない
        sceneTour: z.array(z.enum(SCENE_IDS)).max(MAX_TOUR_SCENES).optional(),
        // 押した物を手に取って見る（docs/specs/ar360-pick-up.md）。無ければ回って弾むだけ
        pickUp: z.boolean().optional(),
        // しばらく触らないと、景色がゆっくり回る（docs/specs/ar360-auto-look.md）。無ければ回らない
        autoLook: z.boolean().optional(),
        // 置いた物を、並びの順に線でつなぐ（docs/specs/ar360-link-line.md）。無ければつながない
        linkLine: z.boolean().optional(),
        // この項目より前に作った設定には無く、流さないとみなす
        ambientSound: z.enum(AMBIENT_SOUNDS).optional(),
        // この項目より前に作った設定には無く、鳴らさないとみなす
        tapSound: z.enum(TAP_SOUNDS).optional(),
        // この項目より前に作った設定には無く、鳴らさないとみなす
        clearSound: z.enum(CLEAR_SOUNDS).optional(),
      })
      .strict(),
    lp: LpSchema,
    ui: z
      .object({
        compass: Position,
        viewToggle: Position,
        sound: Position,
        recenter: Position,
        counter: Position,
        reticle: z.boolean(),
        // 撮影ボタン（R26）。この項目より前に作った設定には無く、出さないとみなす
        photo: Position.optional(),
        // 撮った写真の下に付ける帯の文字。無い・空なら帯を付けない（photo-caption.md）
        photoCaption: singleLine(30).optional(),
        // 撮った日付を、写真の下に入れるか。無ければ入れない（photo-date.md）
        photoDate: z.boolean().optional(),
        // この AR を開く QR コードを、写真の下に入れるか。無ければ入れない（photo-qr.md）
        photoQr: z.boolean().optional(),
        // 撮った写真のまわりに付ける枠。無ければ枠なし（photo-frame.md）
        photoFrame: z.enum(PHOTO_FRAMES).optional(),
      })
      .strict(),
  })
  .strict();

export type Ar360Config = z.infer<typeof Ar360ConfigSchema>;

export type ParseResult = { ok: true; config: Ar360Config } | { ok: false; errors: string[] };

// Claude に直させるための文。どの項目をどう直せばよいかが分かるように日本語で返す
// 上限・下限の単位。数値は単位なし（12 個以下 / 40 文字以下 / 10 以下）
const UNITS: Record<string, string> = { array: '個', string: '文字' };

export const errorMap: ZodErrorMap = (issue, ctx) => {
  if (issue.code === ZodIssueCode.invalid_type) {
    if (issue.received === 'undefined') return { message: '必須です' };
    if (issue.expected === 'object') return { message: 'オブジェクトにしてください' };
    if (issue.expected === 'number') return { message: '数にしてください' };
    return { message: `${issue.expected} にしてください` };
  }
  if (issue.code === ZodIssueCode.too_big) {
    const direction = issue.inclusive ? '以下' : '未満';
    return { message: `${issue.maximum} ${UNITS[issue.type] ?? ''}${direction}にしてください` };
  }
  if (issue.code === ZodIssueCode.too_small) {
    // 下限はどれも「以上」（より大きい、という下限の項目は無い）
    return { message: `${issue.minimum} ${UNITS[issue.type] ?? ''}以上にしてください` };
  }
  return { message: ctx.defaultError };
};

/** LP の項目をまたいだ決まり（AR の種類に依らない） */
export function lpErrors(lp: Lp): string[] {
  // 開始ボタンが許可を求める（R10）ので、無いと体験を始められず、2 つあると押す場所が分からない
  if (lp.blocks.filter((b) => b.type === 'button').length !== 1) {
    return ['lp.blocks: 開始ボタン（type "button"）はちょうど 1 つ置いてください'];
  }
  return [];
}

/** zod の誤りを、Claude に直させる文（項目の場所: 直し方）にする */
export function issueMessages(error: z.ZodError): string[] {
  return error.issues.map(
    (issue) => `${issue.path.length > 0 ? issue.path.join('.') : '(全体)'}: ${issue.message}`,
  );
}

/** 項目をまたいだ決まり（スキーマの形だけでは表せないもの） */
function crossCheck(config: Ar360Config, previous: Ar360Config | null): string[] {
  const errors: string[] = [];
  const manual = config.layout.type === 'manual';
  config.objects.forEach((object, i) => {
    if (manual) {
      if (object.azimuth === undefined)
        errors.push(`objects.${i}.azimuth: 配置が manual のときは必須です`);
      if (object.distance === undefined)
        errors.push(`objects.${i}.distance: 配置が manual のときは必須です`);
    } else if (object.azimuth !== undefined || object.distance !== undefined) {
      errors.push(`objects.${i}: 方角と距離は配置が manual のときだけ書けます`);
    }
  });
  errors.push(...lpErrors(config.lp));
  const { features, ui } = config;
  const ambientSound = features.ambientSound ?? previous?.features.ambientSound ?? 'none';
  const tapSound = features.tapSound ?? previous?.features.tapSound ?? 'none';
  const clearSound = features.clearSound ?? previous?.features.clearSound ?? 'none';
  if (ui.sound !== 'none' && !makesSound({ ...features, ambientSound, tapSound, clearSound })) {
    errors.push(
      'ui.sound: 音のボタンは立体音響・花火・環境音・押したときの音・クリアの音のどれかを ON にしたときだけ出せます',
    );
  }
  if (!features.findGame && (ui.counter !== 'none' || ui.reticle)) {
    errors.push('ui: 見つけた数・照準は見つけるゲームを ON にしたときだけ出せます');
  }
  if (!features.findGame && features.completion?.type === 'message') {
    errors.push(
      'features.completion: クリアのメッセージは見つけるゲームを ON にしたときだけ出せます',
    );
  }
  if (features.findGame && config.objects.every((o) => o.decoy === true)) {
    errors.push(
      'objects: 探す物が 1 つもありません。はずれ（decoy）でない物を 1 つ以上にしてください',
    );
  }
  if (features.findOrder && hasDecoys(config)) {
    errors.push(
      'features.findOrder: はずれのある見つけるゲームでは、見つける順番を決められません。はずれ（decoy）をやめるか、順番（findOrder）を false にしてください',
    );
  }
  if (clearSceneOf(config) !== null && sameAsBackground(config, features.clearScene)) {
    errors.push(
      'features.clearScene: 背景と同じ景色です。変わったことが分かるように別の景色にするか、変えない（"none"）にしてください',
    );
  }
  const tour = tourScenes(config);
  if (new Set(tour).size < tour.length || tour.some((scene) => sameAsBackground(config, scene))) {
    errors.push(
      'features.sceneTour: 同じ景色が 2 つあります。背景とも、ほかの景色とも違う景色にしてください',
    );
  }
  if (tour.length > 0 && clearSceneOf(config) !== null) {
    errors.push(
      'features.sceneTour: 全部見つけたときの景色（clearScene）とは一緒に使えません。どちらかをやめてください',
    );
  }
  if (ui.photoCaption && !showsPhoto(ui.photo ?? previous?.ui.photo)) {
    errors.push(
      'ui.photoCaption: 写真の文字は撮影ボタン（ui.photo）を上か下に出すときだけ入れられます',
    );
  }
  return errors;
}

/** はずれの物が混ざった見つけるゲームか（見つけるゲームが OFF の間、はずれは効かない） */
export function hasDecoys({ features, objects }: Ar360Config): boolean {
  return features.findGame && objects.some((o) => o.decoy === true);
}

/** 決めた順番で見つけるゲームか（見つけるゲームが OFF の間と、編集画面ではずれと両方を選んでいる間は効かない） */
export function hasFindOrder(config: Ar360Config): boolean {
  const { findGame, findOrder } = config.features;
  return findGame && findOrder === true && !hasDecoys(config);
}

/** 見つけるまで物の名前を隠すゲームか（見つけるゲームが OFF の間は効かない） */
export function hidesNames({ features }: Ar360Config): boolean {
  return features.findGame && features.hideNames === true;
}

/** 押した物を手に取って見られるか（見つけるゲームが ON の間は効かない） */
export function picksUp({ features }: Ar360Config): boolean {
  return !features.findGame && features.pickUp === true;
}

/** 線でつなげる物が 2 つ以上あるか。周りを回る物と、見つけるゲームのはずれはつながない（runtime/link-line.js の linkOrder と同じ） */
export function canLink({ features, objects }: Ar360Config): boolean {
  return objects.filter((o) => !o.orbit && !(features.findGame && o.decoy)).length > 1;
}

/** 置いた物を線でつなぐか */
export function linksObjects(config: Ar360Config): boolean {
  return config.features.linkLine === true && canLink(config);
}

/** 説明の出る物があるか。見つけるゲームなら見つけたとき（docs/specs/find-game-info.md）、ほかは押したときに出る */
export function explainsObjects({ objects }: Ar360Config): boolean {
  return objects.some((o) => o.info != null);
}

/** 環境音を流すか（設定に無いのは「なし」と同じ） */
export function playsAmbientSound({ features }: Pick<Ar360Config, 'features'>): boolean {
  return features.ambientSound !== undefined && features.ambientSound !== 'none';
}

/** 物を押すと音が鳴るか（設定に無いのは「なし」と同じ） */
export function playsTapSound({ features }: Pick<Ar360Config, 'features'>): boolean {
  return features.tapSound !== undefined && features.tapSound !== 'none';
}

/** 全部見つけると音が鳴るか（見つけるゲームが OFF なら鳴らない） */
export function playsClearSound({ features }: Pick<Ar360Config, 'features'>): boolean {
  return features.findGame && (features.clearSound ?? 'none') !== 'none';
}

/** 体験中に鳴る音が 1 つでもあるか（音のボタンを出せるか） */
export function makesSound(features: Ar360Config['features']): boolean {
  const played = { features };
  return (
    features.spatialAudio ||
    features.fireworks ||
    playsAmbientSound(played) ||
    playsTapSound(played) ||
    playsClearSound(played)
  );
}

/** 全部見つけたときに替わる景色。変えない・見つけるゲームが OFF なら null */
export function clearSceneOf({ features }: Ar360Config): SceneId | null {
  const { findGame, clearScene = 'none' } = features;
  return findGame && clearScene !== 'none' ? clearScene : null;
}

/** 景色めぐりで移れる、始めの次からの景色（設定に無いのは空と同じ） */
export function tourScenes({ features }: Ar360Config): SceneId[] {
  return features.sceneTour ?? [];
}

function sameAsBackground({ background }: Ar360Config, scene: SceneId | 'none' | undefined) {
  return background.type === 'scene' && background.scene === scene;
}

/** 撮影ボタンを出すか（設定に無いのは「出さない」と同じ） */
export function showsPhoto(photo: Ar360Config['ui']['photo']): boolean {
  return photo !== undefined && photo !== 'none';
}

const PAINTED_BACKGROUND =
  '色で描く背景（type "procedural"。空・山並み・海・街並み・虹など）は使えません';

/**
 * 色で描く背景を断る文。会話に残った前の設定を写しただけのことがあるので、いまの背景（previous）があれば、
 * それを使わせる（画面で「近い景色の〇〇に替わります」と見せているものと違う景色を選ばせない）
 */
function paintedBackgroundError(previous: Ar360Config | null): string {
  const pick =
    '{ "type": "scene", "scene": 景色の id } で、ユーザーの話した場面に合う景色を選んでください';
  if (previous === null) return `background: ${PAINTED_BACKGROUND}。${pick}`;
  const now = JSON.stringify(previous.background);
  return `background: ${PAINTED_BACKGROUND}。いまの背景は ${now} に替わっています。背景を変える依頼でなければ、これをそのまま書いてください。変える依頼なら、${pick}`;
}

/** 前の版にあった、色で描く背景を書いているか（会話の続きで、Claude が前の設定をまねることがある） */
function paintsBackground(value: unknown): boolean {
  const background = (value as { background?: { type?: unknown } | null } | null)?.background;
  return background?.type === 'procedural';
}

/**
 * 設定を検証する。previous は、省いた項目を keepOmitted で引き継ぐ元の設定（Claude の書き出しだけが渡す）。
 * 省いた撮影ボタンは引き継いだ後の場所で確かめる（省いてよいと伝えているので、断らない）
 */
export function parseAr360Config(value: unknown, previous: Ar360Config | null = null): ParseResult {
  if (paintsBackground(value)) return { ok: false, errors: [paintedBackgroundError(previous)] };
  const result = Ar360ConfigSchema.safeParse(value, { errorMap });
  if (!result.success) return { ok: false, errors: issueMessages(result.error) };
  const errors = crossCheck(result.data, previous);
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, config: result.data };
}

/**
 * 書き忘れた周囲の演出を前から引き継ぐか。プリセットを変えた書き出しでは引き継がない
 * （前のプリセットの演出が新しいプリセットに紛れ込むため。決定 131）。preset の無い設定は showcase とみなす
 */
function carriedAmbient(
  previous: Ar360Config,
  next: Ar360Config,
): Ar360Config['features']['ambient'] {
  if (next.features.ambient !== undefined) return undefined;
  const samePreset = next.preset === undefined || next.preset === (previous.preset ?? 'showcase');
  return samePreset ? previous.features.ambient : undefined;
}

/**
 * 書き忘れたクリアのメッセージを前から引き継ぐか。見つけるゲームを OFF にした書き出しでは引き継がない
 * （OFF のまま残すと検証で断られる決まりに反し、出もしないため。決定 169）
 */
function carriedCompletion(previous: Ar360Config, next: Ar360Config): Completion | undefined {
  if (next.features.completion !== undefined || !next.features.findGame) return undefined;
  return previous.features.completion;
}

/** クリアのメッセージを書いて、コードだけを書き忘れたときに、前のコードを引き継ぐか */
function carriedClearCode(previous: Ar360Config, next: Ar360Config): string | undefined {
  const before = previous.features.completion;
  const after = next.features.completion;
  if (before?.type !== 'message' || after?.type !== 'message') return undefined;
  return after.code === undefined ? before.code : undefined;
}

/** クリアのメッセージを書いて、こすって出すかだけを書き忘れたときに、前の値を引き継ぐか */
function carriedCodeScratch(previous: Ar360Config, next: Ar360Config): boolean | undefined {
  const before = previous.features.completion;
  const after = next.features.completion;
  if (before?.type !== 'message' || after?.type !== 'message') return undefined;
  return after.codeScratch === undefined ? before.codeScratch : undefined;
}

/** 書き忘れた見つける順番を前から引き継ぐか。順番が効かない・断られる書き出し（見つけるゲームが OFF・はずれあり）では引き継がない */
function carriedFindOrder(previous: Ar360Config, next: Ar360Config): boolean | undefined {
  if (next.features.findOrder !== undefined || !next.features.findGame || hasDecoys(next)) {
    return undefined;
  }
  return previous.features.findOrder;
}

/** 書き忘れた「名前を隠す」を前から引き継ぐか。効かない書き出し（見つけるゲームが OFF）では引き継がない */
function carriedHideNames(previous: Ar360Config, next: Ar360Config): boolean | undefined {
  if (next.features.hideNames !== undefined || !next.features.findGame) return undefined;
  return previous.features.hideNames;
}

/** 書き忘れたクリアの音を前から引き継ぐか。効かない書き出し（見つけるゲームが OFF）では引き継がない */
function carriedClearSound(previous: Ar360Config, next: Ar360Config): ClearSound | undefined {
  if (next.features.clearSound !== undefined || !next.features.findGame) return undefined;
  return previous.features.clearSound;
}

/** 書き忘れた「ヒントを出す」を前から引き継ぐか。効かない書き出し（見つけるゲームが OFF・はずれあり）では引き継がない */
function carriedFindHint(previous: Ar360Config, next: Ar360Config): boolean | undefined {
  if (next.features.findHint !== undefined || !next.features.findGame || hasDecoys(next)) {
    return undefined;
  }
  return previous.features.findHint;
}

/** 書き忘れた「手に取って見る」を前から引き継ぐか。効かない書き出し（見つけるゲームが ON）では引き継がない */
function carriedPickUp(previous: Ar360Config, next: Ar360Config): boolean | undefined {
  if (next.features.pickUp !== undefined || next.features.findGame) return undefined;
  return previous.features.pickUp;
}

/** 書き忘れた「自動で見回す」を前から引き継ぐか。効かない書き出し（見つけるゲームが ON）では引き継がない */
function carriedAutoLook(previous: Ar360Config, next: Ar360Config): boolean | undefined {
  if (next.features.autoLook !== undefined || next.features.findGame) return undefined;
  return previous.features.autoLook;
}

/** 書き忘れた背景の正面の向きを前から引き継ぐか。別の景色・画像に替えた書き出しでは引き継がない */
function carriedTurn(previous: Ar360Config, next: Ar360Config): number | undefined {
  const [before, after] = [previous.background, next.background];
  if (after.turn !== undefined || panoramaFile(before) !== panoramaFile(after)) return undefined;
  return before.turn;
}

/**
 * 書き忘れた景色めぐりを前から引き継ぐか。背景に選び直した景色は除く。
 * 一緒に使えない「全部見つけたときの景色」を書いた書き出しでは引き継がない
 */
function carriedSceneTour(previous: Ar360Config, next: Ar360Config): SceneId[] | undefined {
  if (next.features.sceneTour !== undefined || clearSceneOf(next) !== null) return undefined;
  return previous.features.sceneTour?.filter((scene) => !sameAsBackground(next, scene));
}

/** 引き継いだ後の設定に景色めぐりがあるか。一緒に使えない「全部見つけたときの景色」を引き継ぐかを、ここで決める */
function hasTourAfter(previous: Ar360Config, next: Ar360Config): boolean {
  const sceneTour = next.features.sceneTour ?? carriedSceneTour(previous, next) ?? [];
  return sceneTour.length > 0;
}

/** 書き忘れた「全部見つけたときの景色」を前から引き継ぐか。効かない・断られる書き出し（見つけるゲームが OFF・背景と同じ景色・景色めぐりがある）では引き継がない */
function carriedClearScene(
  previous: Ar360Config,
  next: Ar360Config,
): Ar360Config['features']['clearScene'] {
  const { clearScene } = previous.features;
  if (next.features.clearScene !== undefined || !next.features.findGame) return undefined;
  if (hasTourAfter(previous, next)) return undefined;
  return sameAsBackground(next, clearScene) ? undefined : clearScene;
}

/**
 * 書き忘れた写真の文字を前から引き継ぐか。撮影ボタンを出さない書き出しでは引き継がない
 * （文字だけ残すと検証で断られる決まりに反するため）。撮影ボタンも書き忘れていたら、引き継いだ後の場所で見る
 */
function carriedPhotoCaption(previous: Ar360Config, next: Ar360Config): string | undefined {
  if (next.ui.photoCaption !== undefined) return undefined;
  return showsPhoto(next.ui.photo ?? previous.ui.photo) ? previous.ui.photoCaption : undefined;
}

/** 書き忘れた写真の日付を前から引き継ぐか。撮影ボタンを出さない書き出しでは引き継がない */
function carriedPhotoDate(previous: Ar360Config, next: Ar360Config): boolean | undefined {
  if (next.ui.photoDate !== undefined) return undefined;
  return showsPhoto(next.ui.photo ?? previous.ui.photo) ? previous.ui.photoDate : undefined;
}

/** 書き忘れた写真の QR コードを前から引き継ぐか。撮影ボタンを出さない書き出しでは引き継がない */
function carriedPhotoQr(previous: Ar360Config, next: Ar360Config): boolean | undefined {
  if (next.ui.photoQr !== undefined) return undefined;
  return showsPhoto(next.ui.photo ?? previous.ui.photo) ? previous.ui.photoQr : undefined;
}

/** 書き忘れた写真の枠を前から引き継ぐか。撮影ボタンを出さない書き出しでは引き継がない */
function carriedPhotoFrame(
  previous: Ar360Config,
  next: Ar360Config,
): Ar360Config['ui']['photoFrame'] {
  if (next.ui.photoFrame !== undefined) return undefined;
  return showsPhoto(next.ui.photo ?? previous.ui.photo) ? previous.ui.photoFrame : undefined;
}

/**
 * Claude が書き出した設定で、プリセットの記録・周囲の演出・撮影ボタン・写真の文字・写真の日付・写真の QR コード・写真の枠・クリアのメッセージ（と、その中のコード）・押したときの演出・登場のしかた・見つける順番・名前を隠す設定・見つからないときのヒント・全部見つけたときの景色・景色めぐり・手に取って見る設定・自動で見回す設定・物をつなぐ線・環境音・押したときの音・背景の正面の向きを省いていたら前の値を残す（決定 121・156・164・194）。
 * set_ar_config は設定を丸ごと置き換えるので、書き忘れると記録や演出が黙って消えるため。
 * 演出を消すときは type "none" を明示させる
 */
export function keepOmitted(previous: Ar360Config | null, next: Ar360Config): Ar360Config {
  if (previous === null) return next;
  let kept = next;
  if (kept.preset === undefined && previous.preset !== undefined) {
    kept = { ...kept, preset: previous.preset };
  }
  const ambient = carriedAmbient(previous, next);
  if (ambient !== undefined) {
    kept = { ...kept, features: { ...kept.features, ambient } };
  }
  if (next.ui.photo === undefined && previous.ui.photo !== undefined) {
    kept = { ...kept, ui: { ...kept.ui, photo: previous.ui.photo } };
  }
  const photoCaption = carriedPhotoCaption(previous, next);
  if (photoCaption !== undefined) kept = { ...kept, ui: { ...kept.ui, photoCaption } };
  const photoDate = carriedPhotoDate(previous, next);
  if (photoDate !== undefined) kept = { ...kept, ui: { ...kept.ui, photoDate } };
  const photoQr = carriedPhotoQr(previous, next);
  if (photoQr !== undefined) kept = { ...kept, ui: { ...kept.ui, photoQr } };
  const photoFrame = carriedPhotoFrame(previous, next);
  if (photoFrame !== undefined) kept = { ...kept, ui: { ...kept.ui, photoFrame } };
  if (next.features.tap === undefined && previous.features.tap !== undefined) {
    kept = { ...kept, features: { ...kept.features, tap: previous.features.tap } };
  }
  if (next.features.entrance === undefined && previous.features.entrance !== undefined) {
    kept = { ...kept, features: { ...kept.features, entrance: previous.features.entrance } };
  }
  if (next.features.ambientSound === undefined && previous.features.ambientSound !== undefined) {
    const { ambientSound } = previous.features;
    kept = { ...kept, features: { ...kept.features, ambientSound } };
  }
  const fireworkColors = carriedFireworkColors(previous.features, next.features);
  if (fireworkColors !== undefined) {
    kept = { ...kept, features: { ...kept.features, fireworkColors } };
  }
  if (next.features.tapSound === undefined && previous.features.tapSound !== undefined) {
    kept = { ...kept, features: { ...kept.features, tapSound: previous.features.tapSound } };
  }
  const clearSound = carriedClearSound(previous, next);
  if (clearSound !== undefined) {
    kept = { ...kept, features: { ...kept.features, clearSound } };
  }
  const turn = carriedTurn(previous, next);
  if (turn !== undefined) kept = { ...kept, background: { ...kept.background, turn } };
  const findOrder = carriedFindOrder(previous, next);
  if (findOrder !== undefined) {
    kept = { ...kept, features: { ...kept.features, findOrder } };
  }
  const hideNames = carriedHideNames(previous, next);
  if (hideNames !== undefined) {
    kept = { ...kept, features: { ...kept.features, hideNames } };
  }
  const findHint = carriedFindHint(previous, next);
  if (findHint !== undefined) {
    kept = { ...kept, features: { ...kept.features, findHint } };
  }
  const clearScene = carriedClearScene(previous, next);
  if (clearScene !== undefined) {
    kept = { ...kept, features: { ...kept.features, clearScene } };
  }
  const sceneTour = carriedSceneTour(previous, next);
  if (sceneTour !== undefined) {
    kept = { ...kept, features: { ...kept.features, sceneTour } };
  }
  const pickUp = carriedPickUp(previous, next);
  if (pickUp !== undefined) {
    kept = { ...kept, features: { ...kept.features, pickUp } };
  }
  const autoLook = carriedAutoLook(previous, next);
  if (autoLook !== undefined) {
    kept = { ...kept, features: { ...kept.features, autoLook } };
  }
  if (next.features.linkLine === undefined && previous.features.linkLine !== undefined) {
    kept = { ...kept, features: { ...kept.features, linkLine: previous.features.linkLine } };
  }
  const completion = carriedCompletion(previous, next);
  if (completion !== undefined) {
    kept = { ...kept, features: { ...kept.features, completion } };
  }
  const code = carriedClearCode(previous, next);
  if (code !== undefined && next.features.completion?.type === 'message') {
    const withCode = { ...next.features.completion, code };
    kept = { ...kept, features: { ...kept.features, completion: withCode } };
  }
  const codeScratch = carriedCodeScratch(previous, next);
  if (codeScratch !== undefined && kept.features.completion?.type === 'message') {
    const withScratch = { ...kept.features.completion, codeScratch };
    kept = { ...kept, features: { ...kept.features, completion: withScratch } };
  }
  return kept;
}

/** 引き継がなかった景色めぐりを伝える文。一緒に使えない「全部見つけたときの景色」を書いた・残る景色が無くなった場合 */
function droppedSceneTour(previous: Ar360Config, next: Ar360Config): string {
  if (next.features.sceneTour !== undefined || tourScenes(previous).length === 0) return '';
  if (clearSceneOf(next) !== null) {
    return '全部見つけたときの景色を書いたので、景色めぐり（features.sceneTour）は引き継ぎませんでした。';
  }
  if (hasTourAfter(previous, next)) return '';
  return '背景が、景色めぐりの景色と同じになったので、景色めぐり（features.sceneTour）は無くなりました。続けるときは features.sceneTour に別の景色を書いてください。';
}

/** 背景を同じ景色にした・景色めぐりがあるために引き継がなかった、全部見つけたときの景色を伝える文。黙って消すと、Claude もユーザーも気づけない */
function droppedClearScene(previous: Ar360Config, next: Ar360Config): string {
  const { clearScene } = previous.features;
  if (next.features.clearScene !== undefined || !next.features.findGame) return '';
  if ((clearScene ?? 'none') !== 'none' && hasTourAfter(previous, next)) {
    return '景色めぐり（features.sceneTour）があるので、全部見つけたときの景色（features.clearScene）は引き継ぎませんでした。';
  }
  if (!sameAsBackground(next, clearScene)) return '';
  return `背景が、全部見つけたときの景色（${clearScene}）と同じになったので、features.clearScene は引き継がず、全部見つけても景色は変わりません。変えるときは features.clearScene に別の景色を書いてください。`;
}

/**
 * keepOmitted で前の値を引き継いだ項目を、Claude に返す文にする（引き継いだものが無ければ空文字）。
 * 伝えないと、演出を消したつもりの Claude が「消しました」と返し、プレビューには残る
 */
export function keptNotice(previous: Ar360Config | null, next: Ar360Config): string {
  if (previous === null) return '';
  const kept: string[] = [];
  if (next.preset === undefined && previous.preset !== undefined) {
    kept.push(`preset（${previous.preset}）`);
  }
  const ambient = carriedAmbient(previous, next);
  // 前が「なし」なら、引き継いでも何も出ていないので伝えない（決定 122）
  const ambientKept = ambient !== undefined && ambient.type !== 'none';
  if (ambientKept) kept.push(`features.ambient（${ambient.type}）`);
  const photo = next.ui.photo === undefined ? previous.ui.photo : undefined;
  // 前が「出さない」なら、引き継いでも何も出ていないので伝えない（周囲の演出の「なし」と同じ）
  const photoKept = photo !== undefined && photo !== 'none';
  if (photoKept) kept.push(`ui.photo（${photo}）`);
  const photoCaption = carriedPhotoCaption(previous, next);
  // 前が空なら、引き継いでも帯は付かないので伝えない
  if (photoCaption) kept.push(`ui.photoCaption（${photoCaption}）`);
  const photoDateKept = carriedPhotoDate(previous, next) === true;
  if (photoDateKept) kept.push('ui.photoDate（true）');
  const photoQrKept = carriedPhotoQr(previous, next) === true;
  if (photoQrKept) kept.push('ui.photoQr（true）');
  const photoFrame = carriedPhotoFrame(previous, next);
  const photoFrameKept = photoFrame !== undefined && photoFrame !== 'none';
  if (photoFrameKept) kept.push(`ui.photoFrame（${photoFrame}）`);
  const completion = carriedCompletion(previous, next);
  const completionKept = completion !== undefined && completion.type !== 'none';
  if (completionKept) kept.push(`features.completion（${completion.type}）`);
  const clearCode = carriedClearCode(previous, next);
  // 前が空なら、引き継いでもコードは出ないので伝えない
  if (clearCode) kept.push(`features.completion.code（${clearCode}）`);
  // コードが空の間は効かないので、残しても伝えない
  const hasCode =
    next.features.completion?.type === 'message' && (next.features.completion.code || clearCode);
  const scratchKept = Boolean(hasCode) && carriedCodeScratch(previous, next) === true;
  if (scratchKept) kept.push('features.completion.codeScratch（true）');
  const tap = next.features.tap === undefined ? previous.features.tap : undefined;
  const tapKept = tap !== undefined && tap !== 'none';
  if (tapKept) kept.push(`features.tap（${tap}）`);
  const entrance = next.features.entrance === undefined ? previous.features.entrance : undefined;
  const entranceKept = entrance !== undefined && entrance !== 'pop';
  if (entranceKept) kept.push(`features.entrance（${entrance}）`);
  const findOrderKept = carriedFindOrder(previous, next) === true;
  if (findOrderKept) kept.push('features.findOrder（true）');
  const hideNamesKept = carriedHideNames(previous, next) === true;
  if (hideNamesKept) kept.push('features.hideNames（true）');
  const findHintKept = carriedFindHint(previous, next) === true;
  if (findHintKept) kept.push('features.findHint（true）');
  const clearScene = carriedClearScene(previous, next);
  const clearSceneKept = clearScene !== undefined && clearScene !== 'none';
  if (clearSceneKept) kept.push(`features.clearScene（${clearScene}）`);
  const tour = carriedSceneTour(previous, next) ?? [];
  if (tour.length > 0) kept.push(`features.sceneTour（${tour.join(', ')}）`);
  const pickUpKept = carriedPickUp(previous, next) === true;
  if (pickUpKept) kept.push('features.pickUp（true）');
  const autoLookKept = carriedAutoLook(previous, next) === true;
  if (autoLookKept) kept.push('features.autoLook（true）');
  const linkLineKept = next.features.linkLine === undefined && previous.features.linkLine === true;
  if (linkLineKept) kept.push('features.linkLine（true）');
  const fireworkColors = carriedFireworkColors(previous.features, next.features);
  // 花火が OFF なら、色を残しても何も出ないので伝えない
  const fireworkColorsKept = fireworkColors !== undefined && next.features.fireworks;
  if (fireworkColorsKept) kept.push(fireworkColorsEntry(fireworkColors));
  const ambientSound =
    next.features.ambientSound === undefined ? previous.features.ambientSound : undefined;
  const ambientSoundKept = ambientSound !== undefined && ambientSound !== 'none';
  if (ambientSoundKept) kept.push(`features.ambientSound（${ambientSound}）`);
  const tapSound = next.features.tapSound === undefined ? previous.features.tapSound : undefined;
  const tapSoundKept = tapSound !== undefined && tapSound !== 'none';
  if (tapSoundKept) kept.push(`features.tapSound（${tapSound}）`);
  const clearSound = carriedClearSound(previous, next);
  const clearSoundKept = clearSound !== undefined && clearSound !== 'none';
  if (clearSoundKept) kept.push(`features.clearSound（${clearSound}）`);
  const turn = carriedTurn(previous, next);
  // 前が画像の中央（0）なら、引き継いでも何も変わらないので伝えない
  if (turn) kept.push(`background.turn（${turn}）`);
  const before = previous.features.ambient;
  // プリセットを変えて引き継がなかった演出（決定 131）。残すつもりだった Claude が書き直せるように伝える
  const droppedAmbient =
    ambient === undefined &&
    next.features.ambient === undefined &&
    before !== undefined &&
    before.type !== 'none'
      ? `preset を変えたので、書かれていなかった features.ambient（${before.type}）は引き継がず、演出なしにしました。残すときは features.ambient を書いてください。`
      : '';
  const dropped =
    droppedAmbient + droppedClearScene(previous, next) + droppedSceneTour(previous, next);
  if (kept.length === 0) return dropped;
  const howToRemove = [
    ambientKept
      ? '周囲の演出を消すときは features.ambient に { "type": "none" } を書いてください。'
      : '',
    photoKept ? '撮影ボタンを消すときは ui.photo に "none" を書いてください。' : '',
    photoCaption ? '写真の文字を消すときは ui.photoCaption に "" を書いてください。' : '',
    photoDateKept
      ? '写真に日付を入れるのをやめるときは ui.photoDate に false を書いてください。'
      : '',
    photoQrKept
      ? '写真に QR コードを入れるのをやめるときは ui.photoQr に false を書いてください。'
      : '',
    photoFrameKept ? '写真の枠を消すときは ui.photoFrame に "none" を書いてください。' : '',
    completionKept
      ? 'クリアのメッセージを消すときは features.completion に { "type": "none" } を書いてください。'
      : '',
    clearCode
      ? 'クリアのカードのコードを消すときは features.completion.code に "" を書いてください。'
      : '',
    scratchKept
      ? 'コードを始めから見せるときは features.completion.codeScratch に false を書いてください。'
      : '',
    tapKept ? '押したときの演出を消すときは features.tap に "none" を書いてください。' : '',
    entranceKept
      ? '登場のしかたを元のふくらむ動きに戻すときは features.entrance に "pop" を書いてください。'
      : '',
    findOrderKept
      ? 'どの順でも見つかるように戻すときは features.findOrder に false を書いてください。'
      : '',
    hideNamesKept
      ? '始めから名前を見せるときは features.hideNames に false を書いてください。'
      : '',
    findHintKept
      ? '見つからないときのヒントをやめるときは features.findHint に false を書いてください。'
      : '',
    clearSceneKept
      ? '全部見つけても景色を変えないときは features.clearScene に "none" を書いてください。'
      : '',
    tour.length > 0 ? '景色めぐりをやめるときは features.sceneTour に [] を書いてください。' : '',
    pickUpKept ? '手に取って見るのをやめるときは features.pickUp に false を書いてください。' : '',
    autoLookKept
      ? '自動で見回すのをやめるときは features.autoLook に false を書いてください。'
      : '',
    linkLineKept
      ? '置いた物をつなぐ線をやめるときは features.linkLine に false を書いてください。'
      : '',
    fireworkColorsKept ? FIREWORK_COLORS_RESET : '',
    ambientSoundKept ? '環境音を消すときは features.ambientSound に "none" を書いてください。' : '',
    tapSoundKept ? '押したときの音を消すときは features.tapSound に "none" を書いてください。' : '',
    clearSoundKept ? 'クリアの音を消すときは features.clearSound に "none" を書いてください。' : '',
    turn ? '画像の中央を正面に戻すときは background.turn に 0 を書いてください。' : '',
  ].join('');
  return `${kept.join('と ')}は書かれていなかったので、前の値を残しました。${howToRemove}${dropped}`;
}
