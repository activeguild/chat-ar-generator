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

// 生成ページのフォルダ内のファイルだけを指す（パスや URL を書かせない）
const ImageBackground = z
  .object({ type: z.literal('image'), file: z.enum(['pano.jpg', 'pano.png']) })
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
const errorMap: ZodErrorMap = (issue, ctx) => {
  if (issue.code === ZodIssueCode.invalid_type) {
    if (issue.received === 'undefined') return { message: '必須です' };
    if (issue.expected === 'object') return { message: 'オブジェクトにしてください' };
  }
  if (issue.code === ZodIssueCode.too_big && issue.type === 'array') {
    return { message: `${issue.maximum} 個以下にしてください` };
  }
  if (issue.code === ZodIssueCode.too_small && issue.type === 'array') {
    return { message: `${issue.minimum} 個以上にしてください` };
  }
  if (issue.code === ZodIssueCode.too_big && issue.type === 'string') {
    return { message: `${issue.maximum} 文字以下にしてください` };
  }
  if (issue.code === ZodIssueCode.too_small && issue.type === 'string') {
    return { message: `${issue.minimum} 文字以上にしてください` };
  }
  if (issue.code === ZodIssueCode.too_big && issue.type === 'number') {
    return { message: `${issue.maximum} ${issue.inclusive ? '以下' : '未満'}にしてください` };
  }
  if (issue.code === ZodIssueCode.too_small && issue.type === 'number') {
    return { message: `${issue.minimum} 以上にしてください` };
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
