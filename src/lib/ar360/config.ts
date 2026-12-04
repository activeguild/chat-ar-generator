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

export const Ar360ConfigSchema = z
  .object({
    title: z.string().min(1).max(40),
    description: z.string().max(200),
    background: z.discriminatedUnion('type', [ProceduralBackground, ImageBackground]),
    objects: z
      .array(
        z
          .object({ shape: z.enum(OBJECT_SHAPES), color: Color, label: z.string().max(12) })
          .strict(),
      )
      .min(1)
      .max(12),
    radius: z.number().min(2).max(10),
    features: z
      .object({
        findGame: z.boolean(),
        spatialAudio: z.boolean(),
        fireworks: z.boolean(),
        walking: z.boolean(),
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

export function parseAr360Config(value: unknown): ParseResult {
  const result = Ar360ConfigSchema.safeParse(value, { errorMap });
  if (result.success) return { ok: true, config: result.data };
  return {
    ok: false,
    errors: result.error.issues.map(
      (issue) => `${issue.path.length > 0 ? issue.path.join('.') : '(全体)'}: ${issue.message}`,
    ),
  };
}
