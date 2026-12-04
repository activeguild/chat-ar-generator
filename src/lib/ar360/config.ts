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

/** アップロードした 360 度画像の名前。生成ページのフォルダ内のファイルだけを指す（パスや URL を書かせない） */
export const PANO_FILE = /^pano(-[1-9][0-9]*)?\.(jpg|png)$/;

const ImageBackground = z
  .object({ type: z.literal('image'), file: z.string().regex(PANO_FILE) })
  .strict();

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
]);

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
        layout: z.enum(['center', 'bottom', 'left']),
        background: LpBackground,
        textColor: Color,
        buttonColor: Color,
        buttonTextColor: Color,
        heading: z.string().min(1).max(40),
        body: z.string().max(200),
        button: z.string().min(1).max(20),
        showHowTo: z.boolean(),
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

const errorMap: ZodErrorMap = (issue, ctx) => {
  if (issue.code === ZodIssueCode.invalid_type) {
    if (issue.received === 'undefined') return { message: '必須です' };
    if (issue.expected === 'object') return { message: 'オブジェクトにしてください' };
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
  const result = Ar360ConfigSchema.safeParse(value, { errorMap });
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

// LP・UI・配置を選べるようにする前に保存した設定。読み込むときに今の形へ読み替える
const LegacyAr360ConfigSchema = Ar360ConfigSchema.omit({ layout: true, lp: true, ui: true })
  .extend({
    objects: z
      .array(
        z
          .object({ shape: z.enum(OBJECT_SHAPES), color: Color, label: z.string().max(12) })
          .strict(),
      )
      .min(1)
      .max(12),
    radius: z.number().min(2).max(10),
  })
  .strict();

/** 以前の設定を、そのときの見た目（中央の LP・ぐるり一周・同じ UI の位置）の今の形に読み替える */
export function upgradeLegacyConfig(legacy: z.infer<typeof LegacyAr360ConfigSchema>): Ar360Config {
  const { radius, ...rest } = legacy;
  const { findGame, spatialAudio, fireworks } = legacy.features;
  return {
    ...rest,
    layout: { type: 'ring', distance: radius },
    lp: {
      layout: 'center',
      background: { type: 'solid', color: '#FBF7EF' },
      textColor: '#14213D',
      buttonColor: '#F2A541',
      buttonTextColor: '#14213D',
      heading: legacy.title,
      body: legacy.description,
      button: 'カメラとセンサーを使って始める',
      showHowTo: true,
    },
    ui: {
      compass: 'top',
      viewToggle: 'bottom',
      sound: spatialAudio || fireworks ? 'bottom' : 'none',
      recenter: 'bottom',
      counter: findGame ? 'top' : 'none',
      reticle: findGame,
    },
  };
}

/** project.json に保存した設定。以前の形でも読める */
export const StoredAr360ConfigSchema = z.union([
  Ar360ConfigSchema,
  LegacyAr360ConfigSchema.transform(upgradeLegacyConfig),
]);
