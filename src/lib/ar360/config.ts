import { type ZodErrorMap, ZodIssueCode, z } from 'zod';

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
] as const;

/** 色の形（#RRGGBB） */
export const HEX_COLOR = /^#[0-9A-Fa-f]{6}$/;
export const Color = z.string().regex(HEX_COLOR, '#RRGGBB の形にしてください');

const ProceduralBackground = z
  .object({
    type: z.literal('procedural'),
    sky: z.object({ top: Color, middle: Color, horizon: Color }).strict(),
    stars: z.number().int().min(0).max(800),
    celestial: z.enum(['sun', 'moon', 'none']),
    celestialAzimuth: z.number().min(0).lt(360),
    mountains: z.object({ far: Color, near: Color }).strict(),
    ground: Color,
    gridLine: Color,
  })
  .strict();

/** アップロードした画像の名前。生成ページのフォルダ内のファイルだけを指す（パスや URL を書かせない） */
export const IMAGE_FILE = /^image-[1-9][0-9]*\.(jpg|png)$/;

export const ImageFile = z
  .string()
  .regex(IMAGE_FILE, 'アップロードした画像の名前（例 image-1.jpg）にしてください');

const ImageBackground = z.object({ type: z.literal('image'), file: ImageFile }).strict();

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
  z.object({ type: z.literal('manual') }).strict(),
]);

const LpBackground = z.discriminatedUnion('type', [
  z.object({ type: z.literal('solid'), color: Color }).strict(),
  z.object({ type: z.literal('gradient'), from: Color, to: Color }).strict(),
  z.object({ type: z.literal('blurredPanorama') }).strict(),
  z.object({ type: z.literal('image'), file: ImageFile, dim: z.number().min(0).max(0.8) }).strict(),
]);

const Size = z.enum(['small', 'medium', 'large']);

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
]);

export type LpBlock = z.infer<typeof LpBlock>;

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
export const AMBIENT_TYPES = ['snow', 'petals', 'confetti', 'sparkle'] as const;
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

/** 見つけるゲームで全部見つけたときに出すメッセージ（R27）。周囲の演出と同じく「なし」を明示できる形にする（決定 164） */
export const Completion = z.discriminatedUnion('type', [
  z.object({ type: z.literal('none') }).strict(),
  z
    .object({
      type: z.literal('message'),
      heading: z.string().min(1).max(20),
      text: z.string().max(120),
    })
    .strict(),
]);

export type Completion = z.infer<typeof Completion>;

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
    blocks: z.array(LpBlock).min(1).max(12),
  })
  .strict();

export type Lp = z.infer<typeof LpSchema>;

export const Ar360ConfigSchema = z
  .object({
    // AR の種類（画像トラッキングと見分ける）。この項目より前に作った設定には無く、360 度とみなす
    arType: z.literal('ar360').optional(),
    preset: z.enum(PRESET_IDS).optional(),
    title: z.string().min(1).max(40),
    description: z.string().max(200),
    background: z.discriminatedUnion('type', [ProceduralBackground, ImageBackground]),
    objects: z
      .array(
        z
          .object({
            shape: z.enum(OBJECT_SHAPES),
            color: Color,
            label: z.string().max(12),
            scale: z.number().min(0.2).max(3).optional(),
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
        walking: z.boolean(),
        ambient: Ambient.optional(),
        // この項目より前に作った設定には無く、出さない（いままでの 3 秒の表示）とみなす
        completion: Completion.optional(),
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
      })
      .strict(),
  })
  .strict();

export type Ar360Config = z.infer<typeof Ar360ConfigSchema>;

export type ParseResult = { ok: true; config: Ar360Config } | { ok: false; errors: string[] };

// Claude に直させるための文。どの項目をどう直せばよいかが分かるように日本語で返す
// 上限・下限の単位。数値は単位なし（12 個以下 / 40 文字以下 / 10 以下）
const UNITS: Record<string, string> = { array: '個', string: '文字' };

const OTHER_ERROR = '値が正しくありません';

/** 型の誤りの文（zod の expected ごと） */
const TYPE_MESSAGES: Record<string, string> = {
  object: 'オブジェクトにしてください',
  number: '数にしてください',
  integer: '整数にしてください',
  string: '文字列にしてください',
  boolean: 'true か false にしてください',
  array: '配列にしてください',
};

// 値は Claude が書く形のまま示す（文字列は " 付き）
const quote = (value: unknown) => JSON.stringify(value);
const choices = (values: readonly unknown[]) => values.map(quote).join('・');
/** 受け取った値は長くても先頭だけ示す（とても長い値がそのまま誤りの文・編集画面の一覧に入らないように） */
const MAX_RECEIVED = 40;
// 文字は見た目の 1 文字（書記素）で数えて切る。UTF-16 で切ると絵文字の片割れが残り、Claude の API が受け付けない。
// code point で切っても国旗・家族の絵文字（複数の code point）が途中で切れる
const graphemes = new Intl.Segmenter('ja', { granularity: 'grapheme' });
const shown = (value: unknown) => {
  const chars = Array.from(graphemes.segment(quote(value)), (s) => s.segment);
  return chars.length > MAX_RECEIVED ? `${chars.slice(0, MAX_RECEIVED).join('')}…` : chars.join('');
};
const rejected = (received: unknown) => `（${shown(received)} は選べません）`;
const oneOf = (options: readonly unknown[]) => `${choices(options)} のどれかにしてください`;
const required = (fix: string) => `必須です。${fix}`;

/** 列挙（z.enum）に文字列でない値が来たとき、zod は選べる値を expected に 'a' | 'b' の文字列で入れる */
const ENUM_EXPECTED = /^'[^']*'( \| '[^']*')*$/;
const enumOptions = (expected: string) => expected.split(' | ').map((o) => o.slice(1, -1));

export const errorMap: ZodErrorMap = (issue, ctx) => {
  if (issue.code === ZodIssueCode.invalid_type) {
    if (ENUM_EXPECTED.test(issue.expected)) {
      const options = enumOptions(issue.expected);
      const message =
        issue.received === 'undefined'
          ? required(oneOf(options))
          : oneOf(options) + rejected(ctx.data);
      return { message };
    }
    if (issue.received === 'undefined') return { message: '必須です' };
    return { message: TYPE_MESSAGES[issue.expected] ?? OTHER_ERROR };
  }
  if (issue.code === ZodIssueCode.too_big) {
    const direction = issue.inclusive ? '以下' : '未満';
    return { message: `${issue.maximum} ${UNITS[issue.type] ?? ''}${direction}にしてください` };
  }
  if (issue.code === ZodIssueCode.too_small) {
    // 下限はどれも「以上」（より大きい、という下限の項目は無い）
    return { message: `${issue.minimum} ${UNITS[issue.type] ?? ''}以上にしてください` };
  }
  if (issue.code === ZodIssueCode.invalid_union_discriminator) {
    // 種類の項目に書かれていた値は誤りに入らない。この誤りの data は種類の項目を持つオブジェクト
    const received: unknown = ctx.data[String(issue.path.at(-1))];
    const list = oneOf(issue.options);
    return { message: received === undefined ? required(list) : list + rejected(received) };
  }
  if (issue.code === ZodIssueCode.invalid_enum_value) {
    return { message: oneOf(issue.options) + rejected(issue.received) };
  }
  if (issue.code === ZodIssueCode.invalid_literal) {
    const value = `${quote(issue.expected)} にしてください`;
    return {
      message: issue.received === undefined ? required(value) : value + rejected(issue.received),
    };
  }
  if (issue.code === ZodIssueCode.unrecognized_keys) {
    return { message: `書けない項目です（${choices(issue.keys)}）` };
  }
  // 項目に個別の文があればそれが使われ、ここには来ない。英語の既定の文を出さない
  return { message: OTHER_ERROR };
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
function crossCheck(config: Ar360Config): string[] {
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
  if (ui.sound !== 'none' && !features.spatialAudio && !features.fireworks) {
    errors.push('ui.sound: 音のボタンは立体音響か花火を ON にしたときだけ出せます');
  }
  if (!features.findGame && (ui.counter !== 'none' || ui.reticle)) {
    errors.push('ui: 見つけた数・照準は見つけるゲームを ON にしたときだけ出せます');
  }
  if (!features.findGame && features.completion?.type === 'message') {
    errors.push(
      'features.completion: クリアのメッセージは見つけるゲームを ON にしたときだけ出せます',
    );
  }
  return errors;
}

export function parseAr360Config(value: unknown): ParseResult {
  const result = Ar360ConfigSchema.safeParse(value, { errorMap });
  if (!result.success) return { ok: false, errors: issueMessages(result.error) };
  const errors = crossCheck(result.data);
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

/**
 * Claude が書き出した設定で、プリセットの記録・周囲の演出・撮影ボタン・クリアのメッセージを省いていたら前の値を残す（決定 121・156・164）。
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
  const completion = carriedCompletion(previous, next);
  if (completion !== undefined) {
    kept = { ...kept, features: { ...kept.features, completion } };
  }
  return kept;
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
  const completion = carriedCompletion(previous, next);
  const completionKept = completion !== undefined && completion.type !== 'none';
  if (completionKept) kept.push(`features.completion（${completion.type}）`);
  const before = previous.features.ambient;
  // プリセットを変えて引き継がなかった演出（決定 131）。残すつもりだった Claude が書き直せるように伝える
  const dropped =
    ambient === undefined &&
    next.features.ambient === undefined &&
    before !== undefined &&
    before.type !== 'none'
      ? `preset を変えたので、書かれていなかった features.ambient（${before.type}）は引き継がず、演出なしにしました。残すときは features.ambient を書いてください。`
      : '';
  if (kept.length === 0) return dropped;
  const howToRemove = [
    ambientKept
      ? '周囲の演出を消すときは features.ambient に { "type": "none" } を書いてください。'
      : '',
    photoKept ? '撮影ボタンを消すときは ui.photo に "none" を書いてください。' : '',
    completionKept
      ? 'クリアのメッセージを消すときは features.completion に { "type": "none" } を書いてください。'
      : '',
  ].join('');
  return `${kept.join('と ')}は書かれていなかったので、前の値を残しました。${howToRemove}${dropped}`;
}
