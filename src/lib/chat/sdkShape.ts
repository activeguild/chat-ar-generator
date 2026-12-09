import { z } from 'zod';
import { repairStrings } from './mojibake';

/**
 * Agent SDK のツールに渡す shape。SDK はハンドラを呼ぶ前にこの shape で引数を検証し、通らなければ
 * 英語の「Input validation error」を返してハンドラを呼ばない。それでは API の経路と文言も R6 の回数も
 * 違ってしまうので、SDK の検証では何も弾かず、ハンドラ（parseQuestion / parseAr360Config）で検証する。
 * SDK は Claude に見せる引数の定義（tools/list）もこの shape から作るので、元の shape の定義は残す。
 * 文字化けは検証より前に戻す（化けると 1 文字が 3 文字になり、文字数の上限を超えるため）
 */
export function lenientShape(shape: z.ZodRawShape): z.ZodRawShape {
  return Object.fromEntries(
    Object.entries(shape).map(([key, schema]) => {
      // 通らなかった値は、変えずにそのままハンドラに渡す
      const lenient = z.preprocess(
        repairStrings,
        schema.catch(({ input }: { input: unknown }) => input),
      );
      // .catch は undefined も通すので、そのままだと tools/list で必須の項目が任意になる。
      // 引数の定義を作るとき（zod-to-json-schema）の必須の判定だけ、元の schema に合わせる
      // （MCP の SDK の変換が isOptional を見なくなったら、sdkShape.test.ts の tools/list の比較が落ちる）
      return [key, Object.assign(lenient, { isOptional: () => schema.isOptional() })];
    }),
  );
}
