import type { BetaTool } from '@anthropic-ai/sdk/resources/beta';
import { z } from 'zod';
import { OBJECT_SHAPES } from '../ar360/config';
import { CONFIG_DESCRIPTIONS as D } from '../ar360/configDescriptions';
import type { Question } from '../projects/types';
import { SKIP_IMAGE } from './a2ui';

const color = { type: 'string', description: D.hex };

/** ask_user の引数の項目ごとの説明（TOOLS と QuestionInput の .describe() の両方が使う） */
const QUESTION_DESCRIPTIONS = {
  text: '質問文（200 文字以内）',
  options: '選択肢（0〜8 個）。value は英数字の短い識別子',
  multiple: '複数選択できるか',
  allowText: '自由記述欄を出すか',
  image:
    '画像のアップロードのカードにするか（LP の画像・ロゴ・背景に使う画像が要るとき）。true のときは options を空、multiple と allowText を false にする',
} as const;

export const ASK_USER = 'ask_user';
export const SET_AR_CONFIG = 'set_ar_config';

export const TOOLS: BetaTool[] = [
  {
    name: ASK_USER,
    description:
      'ユーザーに質問を 1 つ出す。画面には質問文・選択肢（ボタン）・自由記述欄・送信ボタンが表示される。image を true にすると、画像のアップロードのカード（「画像を選ぶ」と「画像を使わない」）になり、回答はアップロードした画像の名前か「画像を使わない」で返ってくる。呼ぶとこの返答は終わり、ユーザーの回答がこのツールの結果として返ってくる。1 回の返答で 1 つだけ呼ぶ。',
    input_schema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: QUESTION_DESCRIPTIONS.text },
        options: {
          type: 'array',
          description: QUESTION_DESCRIPTIONS.options,
          items: {
            type: 'object',
            properties: { label: { type: 'string' }, value: { type: 'string' } },
            required: ['label', 'value'],
            additionalProperties: false,
          },
        },
        multiple: { type: 'boolean', description: QUESTION_DESCRIPTIONS.multiple },
        allowText: { type: 'boolean', description: QUESTION_DESCRIPTIONS.allowText },
        image: { type: 'boolean', description: QUESTION_DESCRIPTIONS.image },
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
        title: {
          type: 'string',
          description: D.title,
        },
        description: {
          type: 'string',
          description: D.description,
        },
        background: {
          type: 'object',
          description: D.background.self,
          properties: {
            type: { type: 'string', enum: ['procedural', 'image'] },
            file: { type: 'string', pattern: '^image-[1-9][0-9]*\\.(jpg|png)$' },
            sky: {
              type: 'object',
              description: D.background.sky,
              properties: { top: color, middle: color, horizon: color },
            },
            stars: { type: 'integer', description: D.background.stars },
            celestial: { type: 'string', enum: ['sun', 'moon', 'none'] },
            celestialAzimuth: {
              type: 'number',
              description: D.background.celestialAzimuth,
            },
            mountains: {
              type: 'object',
              description: D.background.mountains,
              properties: { far: color, near: color },
            },
            ground: { ...color, description: D.background.ground },
            gridLine: { ...color, description: D.background.gridLine },
          },
          required: ['type'],
        },
        objects: {
          type: 'array',
          description: D.objects.self,
          items: {
            type: 'object',
            properties: {
              shape: { type: 'string', enum: [...OBJECT_SHAPES] },
              color: color,
              label: {
                type: 'string',
                description: D.objects.label,
              },
              scale: { type: 'number', description: D.objects.scale },
              height: {
                type: 'number',
                description: D.objects.height,
              },
              azimuth: {
                type: 'number',
                description: D.objects.azimuth,
              },
              distance: {
                type: 'number',
                description: D.objects.distance,
              },
              rotation: {
                type: 'object',
                description: D.objects.rotation,
                properties: {
                  x: { type: 'number' },
                  y: { type: 'number' },
                  z: { type: 'number' },
                },
                required: ['x', 'y', 'z'],
              },
              spin: {
                type: 'boolean',
                description: D.objects.spin,
              },
            },
            required: ['shape', 'color', 'label'],
          },
        },
        layout: {
          type: 'object',
          description: D.layout,
          properties: {
            type: { type: 'string', enum: ['ring', 'arc', 'front', 'scatter', 'manual'] },
            distance: { type: 'number' },
            width: { type: 'number' },
            seed: { type: 'integer' },
          },
          required: ['type'],
        },
        lp: {
          type: 'object',
          description: D.lp.self,
          properties: {
            align: {
              type: 'string',
              enum: ['left', 'center'],
              description: D.lp.align,
            },
            verticalPosition: {
              type: 'string',
              enum: ['top', 'center', 'bottom'],
              description: D.lp.verticalPosition,
            },
            background: {
              type: 'object',
              description: D.lp.background.self,
              properties: {
                type: { type: 'string', enum: ['solid', 'gradient', 'blurredPanorama', 'image'] },
                color: color,
                from: color,
                to: color,
                file: {
                  type: 'string',
                  description: D.lp.background.file,
                },
                dim: {
                  type: 'number',
                  description: D.lp.background.dim,
                },
              },
              required: ['type'],
            },
            textColor: { type: 'string', description: D.lp.textColor },
            buttonColor: { type: 'string', description: D.lp.buttonColor },
            buttonTextColor: { type: 'string', description: D.lp.buttonTextColor },
            font: {
              type: 'string',
              enum: ['gothic', 'mincho', 'rounded'],
              description: D.lp.font,
            },
            buttonRadius: {
              type: 'string',
              enum: ['square', 'rounded', 'pill'],
              description: D.lp.buttonRadius,
            },
            blocks: {
              type: 'array',
              description: D.lp.blocks,
              items: {
                type: 'object',
                description: D.lp.block,
                properties: {
                  type: {
                    type: 'string',
                    enum: ['image', 'logo', 'heading', 'text', 'list', 'button', 'howTo', 'spacer'],
                  },
                  text: { type: 'string' },
                  size: { type: 'string', enum: ['small', 'medium', 'large'] },
                  items: { type: 'array', items: { type: 'string' } },
                  file: { type: 'string' },
                  width: { type: 'string', enum: ['small', 'medium', 'full'] },
                  rounded: { type: 'boolean', description: D.lp.rounded },
                  alt: { type: 'string', description: D.lp.alt },
                },
                required: ['type'],
              },
            },
          },
          required: [
            'align',
            'verticalPosition',
            'background',
            'textColor',
            'buttonColor',
            'buttonTextColor',
            'font',
            'buttonRadius',
            'blocks',
          ],
        },
        ui: {
          type: 'object',
          description: D.ui.self,
          properties: {
            compass: {
              type: 'string',
              enum: ['none', 'top', 'bottom'],
              description: D.ui.compass,
            },
            viewToggle: {
              type: 'string',
              enum: ['none', 'top', 'bottom'],
              description: D.ui.viewToggle,
            },
            sound: {
              type: 'string',
              enum: ['none', 'top', 'bottom'],
              description: D.ui.sound,
            },
            recenter: {
              type: 'string',
              enum: ['none', 'top', 'bottom'],
              description: D.ui.recenter,
            },
            counter: {
              type: 'string',
              enum: ['none', 'top', 'bottom'],
              description: D.ui.counter,
            },
            reticle: {
              type: 'boolean',
              description: D.ui.reticle,
            },
          },
          required: ['compass', 'viewToggle', 'sound', 'recenter', 'counter', 'reticle'],
        },
        features: {
          type: 'object',
          properties: {
            findGame: {
              type: 'boolean',
              description: D.features.findGame,
            },
            spatialAudio: { type: 'boolean', description: D.features.spatialAudio },
            fireworks: { type: 'boolean', description: D.features.fireworks },
            walking: { type: 'boolean', description: D.features.walking },
          },
          required: ['findGame', 'spatialAudio', 'fireworks', 'walking'],
        },
      },
      required: ['title', 'description', 'background', 'objects', 'layout', 'features', 'lp', 'ui'],
    },
  },
];

export const QuestionInput = z.object({
  text: z.string().min(1).max(200).describe(QUESTION_DESCRIPTIONS.text),
  options: z
    .array(z.object({ label: z.string().min(1).max(40), value: z.string().min(1).max(40) }))
    .max(8)
    .describe(QUESTION_DESCRIPTIONS.options),
  multiple: z.boolean().describe(QUESTION_DESCRIPTIONS.multiple),
  allowText: z.boolean().describe(QUESTION_DESCRIPTIONS.allowText),
  image: z.boolean().optional().describe(QUESTION_DESCRIPTIONS.image),
});

/** ask_user の誤りを Claude に返す文（API・Claude Code のどちらの経路も同じ文にする） */
export const QUESTION_ERRORS = {
  // parseQuestion が確かめる決まりをすべて書く。どれを破ったかは伝えないので、書いていない決まりは Claude が直せない
  badQuestion:
    '質問の形が正しくありません。text（1〜200 文字）・options（選択肢の配列。8 個まで、自由記述だけなら []。label と value はそれぞれ 1〜40 文字）・multiple と allowText（true か false）は必須で、image は省略するか true か false にします。image が true でなければ、選択肢か自由記述のどちらかが必要です。',
  oneQuestion: '1 回の返答で出せる質問は 1 つだけです。',
} as const;

/** ask_user の入力を検証して質問にする。選択肢も記述欄も無い質問は答えられないので受け付けない（画像のカードを除く） */
export function parseQuestion(id: string, input: unknown): Question | null {
  const result = QuestionInput.safeParse(input);
  if (!result.success) return null;
  const { text, options, multiple, allowText, image } = result.data;
  if (image === true) {
    return { id, text, options: [{ ...SKIP_IMAGE }], multiple: false, allowText: false, image };
  }
  if (options.length === 0 && !allowText) return null;
  return { id, text, options, multiple, allowText, image: false };
}
