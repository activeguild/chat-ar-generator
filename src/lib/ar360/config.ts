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
] as const;

const Color = z.string().regex(/^#[0-9A-Fa-f]{6}$/, '#RRGGBB の形にしてください');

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

const ImageFile = z
  .string()
  .regex(IMAGE_FILE, 'アップロードした画像の名前（例 image-1.jpg）にしてください');

const ImageBackground = z.object({ type: z.literal('image'), file: ImageFile }).strict();

const Position = z.enum(['none', 'top', 'bottom']);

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

export const Ar360ConfigSchema = z
  .object({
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
      })
      .strict(),
    lp: z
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
      .strict(),
    ui: z
      .object({
        compass: Position,
        viewToggle: Position,
        sound: Position,
        recenter: Position,
        counter: Position,
        reticle: z.boolean(),
      })
      .strict(),
  })
  .strict();

export type Ar360Config = z.infer<typeof Ar360ConfigSchema>;

export type ParseResult = { ok: true; config: Ar360Config } | { ok: false; errors: string[] };

// Claude に直させるための文。どの項目をどう直せばよいかが分かるように日本語で返す
// 上限・下限の単位。数値は単位なし（12 個以下 / 40 文字以下 / 10 以下）
const UNITS: Record<string, string> = { array: '個', string: '文字' };

// object・number は個別の文を返すので、ここには入れない
const TYPE_MESSAGES: Record<string, string> = {
  string: '文字列にしてください',
  integer: '整数にしてください',
  boolean: 'true か false にしてください',
  array: '配列にしてください',
};

// 選択肢の項目に文字列でない値（数・null など）が来ると、zod は enum の誤りではなく型の誤りを出し、
// expected に選択肢を「'a' | 'b'」の形でつないで渡す。この形のときは enum の誤りと同じ文にする
const ENUM_EXPECTED = /^'[^']*'(?: \| '[^']*')*$/;

const oneOf = (options: readonly unknown[]) =>
  `${options.map(String).join(' / ')} のどれかにしてください`;

/** 起きない種類（日付・倍数など）は zod の既定の文のまま返す。設定の形を変えて起きるようになったら訳す */
export const configErrorMap: ZodErrorMap = (issue, ctx) => {
  if (issue.code === ZodIssueCode.invalid_type) {
    if (issue.received === 'undefined') return { message: '必須です' };
    if (issue.expected === 'object') return { message: 'オブジェクトにしてください' };
    if (issue.expected === 'number') return { message: '数にしてください' };
    if (ENUM_EXPECTED.test(issue.expected)) {
      return { message: oneOf(issue.expected.split(' | ').map((value) => value.slice(1, -1))) };
    }
    return { message: TYPE_MESSAGES[issue.expected] ?? `${issue.expected} にしてください` };
  }
  if (issue.code === ZodIssueCode.too_big) {
    const direction = issue.inclusive ? '以下' : '未満';
    return { message: `${issue.maximum} ${UNITS[issue.type] ?? ''}${direction}にしてください` };
  }
  if (issue.code === ZodIssueCode.too_small) {
    // 下限はどれも「以上」（より大きい、という下限の項目は無い）
    return { message: `${issue.minimum} ${UNITS[issue.type] ?? ''}以上にしてください` };
  }
  if (issue.code === ZodIssueCode.invalid_enum_value) return { message: oneOf(issue.options) };
  // 送った type の値は zod が渡さない。Claude は送った値を知っているので、選べる値だけを返す
  if (issue.code === ZodIssueCode.invalid_union_discriminator) {
    return { message: oneOf(issue.options) };
  }
  if (issue.code === ZodIssueCode.unrecognized_keys) {
    return { message: `使えない項目があります: ${issue.keys.join(', ')}` };
  }
  return { message: ctx.defaultError };
};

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
  // 開始ボタンが許可を求める（R10）ので、無いと体験を始められず、2 つあると押す場所が分からない
  if (config.lp.blocks.filter((b) => b.type === 'button').length !== 1) {
    errors.push('lp.blocks: 開始ボタン（type "button"）はちょうど 1 つ置いてください');
  }
  const { features, ui } = config;
  if (ui.sound !== 'none' && !features.spatialAudio && !features.fireworks) {
    errors.push('ui.sound: 音のボタンは立体音響か花火を ON にしたときだけ出せます');
  }
  if (!features.findGame && (ui.counter !== 'none' || ui.reticle)) {
    errors.push('ui: 見つけた数・照準は見つけるゲームを ON にしたときだけ出せます');
  }
  return errors;
}

export function parseAr360Config(value: unknown): ParseResult {
  const result = Ar360ConfigSchema.safeParse(value, { errorMap: configErrorMap });
  if (!result.success) {
    return {
      ok: false,
      errors: result.error.issues.map(
        (issue) => `${issue.path.length > 0 ? issue.path.join('.') : '(全体)'}: ${issue.message}`,
      ),
    };
  }
  const errors = crossCheck(result.data);
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, config: result.data };
}
