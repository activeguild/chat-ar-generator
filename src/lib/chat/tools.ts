import type { BetaTool } from '@anthropic-ai/sdk/resources/beta';
import { z } from 'zod';
import { OBJECT_SHAPES } from '../ar360/config';
import type { Question } from '../projects/types';

const color = { type: 'string', description: '#RRGGBB' };

export const ASK_USER = 'ask_user';
export const SET_AR_CONFIG = 'set_ar_config';

export const TOOLS: BetaTool[] = [
  {
    name: ASK_USER,
    description:
      'ユーザーに質問を 1 つ出す。画面には質問文・選択肢（ボタン）・自由記述欄・送信ボタンが表示される。呼ぶとこの返答は終わり、ユーザーの回答がこのツールの結果として返ってくる。1 回の返答で 1 つだけ呼ぶ。',
    input_schema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: '質問文（200 文字以内）' },
        options: {
          type: 'array',
          description: '選択肢（0〜8 個）。value は英数字の短い識別子',
          items: {
            type: 'object',
            properties: { label: { type: 'string' }, value: { type: 'string' } },
            required: ['label', 'value'],
            additionalProperties: false,
          },
        },
        multiple: { type: 'boolean', description: '複数選択できるか' },
        allowText: { type: 'boolean', description: '自由記述欄を出すか' },
      },
      required: ['text', 'options', 'multiple', 'allowText'],
      additionalProperties: false,
    },
  },
  {
    name: SET_AR_CONFIG,
    description:
      '360 度 AR ページの設定を丸ごと渡して書き出す。サーバーが検証し、問題があればエラーの内容を返すので直して呼び直す。書き出すとユーザーの画面のプレビューが更新される。方向性を確認する途中で何度呼んでもよい。',
    input_schema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'ページのタイトル（1〜40 文字）' },
        description: { type: 'string', description: '開始画面の説明文（0〜200 文字）' },
        background: {
          type: 'object',
          description:
            '背景。自動生成なら type "procedural"、ユーザーがアップロードした 360 度画像なら type "image" と file（アップロード時に伝えられた名前。例 "pano-1.jpg"）だけ',
          properties: {
            type: { type: 'string', enum: ['procedural', 'image'] },
            file: { type: 'string', pattern: '^pano(-[1-9][0-9]*)?\\.(jpg|png)$' },
            sky: {
              type: 'object',
              description: '空のグラデーション（上・中・地平線）',
              properties: { top: color, middle: color, horizon: color },
            },
            stars: { type: 'integer', description: '星の数（0〜800）' },
            celestial: { type: 'string', enum: ['sun', 'moon', 'none'] },
            celestialAzimuth: {
              type: 'number',
              description: '太陽や月の方角（度、0 以上 360 未満。0 が正面、90 が右）',
            },
            mountains: {
              type: 'object',
              description: '山並みの色（奥・手前）',
              properties: { far: color, near: color },
            },
            ground: { ...color, description: '地面の色 #RRGGBB' },
            gridLine: { ...color, description: '地面の線の色 #RRGGBB' },
          },
          required: ['type'],
        },
        objects: {
          type: 'array',
          description: 'ユーザーの周りに等間隔で並べるオブジェクト（1〜12 個。先頭が正面）',
          items: {
            type: 'object',
            properties: {
              shape: { type: 'string', enum: [...OBJECT_SHAPES] },
              color,
              label: { type: 'string', description: 'オブジェクトの上に出す名前（0〜12 文字）' },
            },
            required: ['shape', 'color', 'label'],
          },
        },
        radius: { type: 'number', description: '配置の半径 m（2〜10、既定 5）' },
        features: {
          type: 'object',
          properties: {
            findGame: {
              type: 'boolean',
              description: '見つけるゲーム（見つめる・タップ・近づく）',
            },
            spatialAudio: { type: 'boolean', description: '見つけていないものが鳴る立体音響' },
            fireworks: { type: 'boolean', description: '空をタップすると花火、全部見つけると連発' },
            walking: { type: 'boolean', description: '歩数（PC は W・S キー）で前後に移動' },
          },
          required: ['findGame', 'spatialAudio', 'fireworks', 'walking'],
        },
      },
      required: ['title', 'description', 'background', 'objects', 'radius', 'features'],
    },
  },
];

export const QuestionInput = z.object({
  text: z.string().min(1).max(200),
  options: z
    .array(z.object({ label: z.string().min(1).max(40), value: z.string().min(1).max(40) }))
    .max(8),
  multiple: z.boolean(),
  allowText: z.boolean(),
});

/** ask_user の入力を検証して質問にする。選択肢も記述欄も無い質問は答えられないので受け付けない */
export function parseQuestion(id: string, input: unknown): Question | null {
  const result = QuestionInput.safeParse(input);
  if (!result.success) return null;
  const { text, options, multiple, allowText } = result.data;
  if (options.length === 0 && !allowText) return null;
  return { id, text, options, multiple, allowText };
}
