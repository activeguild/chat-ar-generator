import type { BetaTool } from '@anthropic-ai/sdk/resources/beta';
import { z } from 'zod';
import { AMBIENT_AMOUNTS, AMBIENT_TYPES, OBJECT_SHAPES, PRESET_IDS } from '../ar360/config';
import { validLabels } from '../projects/questionLabels';
import type { Question, QuestionPart } from '../projects/types';
import { SKIP_IMAGE } from './a2ui';

const color = { type: 'string', description: '#RRGGBB' };

// 画像のカードの用途と、まとめた質問の説明。API の経路（JSON Schema）と Claude Code の経路（zod の describe）で同じ文を使う
const PURPOSE_DESCRIPTION =
  '画像のカードの用途（image が true のときは必須）。lp = LP の画像・ロゴ・LP の背景（5 MB・4096×4096 画素まで）、background = 360 度背景（10 MB・8192×4096 画素まで。回答で横:縦が 2:1 かどうかが返る）';

const PART_DESCRIPTIONS = {
  questions:
    'まとめた質問（2〜4 個、見出しは重ねない）。使うときは text を前置きの文にし、options を空、multiple と allowText を false にする。各質問は選択肢か自由記述のどちらかが要る',
  label: '見出し（20 文字以内。改行とコロンは使わない。回答の行の頭に付く）',
  text: '質問文（200 文字以内）',
  options: '選択肢（0〜8 個）。label は 1〜40 文字、value は英数字の短い識別子',
  multiple: '複数選択できるか',
  allowText: '自由記述欄を出すか',
};

const OPTIONS_SCHEMA = {
  type: 'array',
  description: PART_DESCRIPTIONS.options,
  items: {
    type: 'object',
    properties: { label: { type: 'string' }, value: { type: 'string' } },
    required: ['label', 'value'],
    additionalProperties: false,
  },
};

export const ASK_USER = 'ask_user';
/** ask_user の入力が parseQuestion を通らなかったときに Claude へ返す文（2 つの経路で同じ） */
export const BAD_QUESTION =
  '質問の形が正しくありません。text は 1〜200 文字、選択肢は 8 個まで（label と value は各 1〜40 文字）、選択肢か自由記述のどちらかが必要です。questions を使うときは 2〜4 個、見出しは 1〜20 文字で重ならないようにし、text の側には選択肢・複数選択・自由記述・画像を付けません。画像のカード（image: true）には purpose（lp か background）が必要です。';
export const SET_AR_CONFIG = 'set_ar_config';

export const TOOLS: BetaTool[] = [
  {
    name: ASK_USER,
    description:
      'ユーザーに質問カードを 1 枚出す。画面には質問文・選択肢（ボタン）・自由記述欄・送信ボタンが表示される。questions を渡すと、1 枚のカードに質問を 2〜4 個まとめて出し（まとめた質問）、text はその前置きの文になる。回答は質問ごとに「見出し: 答え」の行で返り、空欄の質問は「お任せ」になる。image を true にすると、画像のアップロードのカード（「画像を選ぶ」と「画像を使わない」）になり、回答はアップロードした画像の名前か「画像を使わない」で返ってくる（purpose で用途を決める）。呼ぶとこの返答は終わり、ユーザーの回答がこのツールの結果として返ってくる。1 回の返答で 1 つだけ呼ぶ。',
    input_schema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: '質問文（200 文字以内）' },
        options: OPTIONS_SCHEMA,
        multiple: { type: 'boolean', description: '複数選択できるか' },
        allowText: { type: 'boolean', description: '自由記述欄を出すか' },
        image: {
          type: 'boolean',
          description:
            '画像のアップロードのカードにするか（LP の画像・ロゴ・LP の背景や 360 度背景に使う画像が要るとき）。true のときは purpose を必ず付け、options を空、multiple と allowText を false にする。questions とは一緒に使えない',
        },
        purpose: {
          type: 'string',
          enum: ['lp', 'background'],
          description: PURPOSE_DESCRIPTION,
        },
        questions: {
          type: 'array',
          description: PART_DESCRIPTIONS.questions,
          items: {
            type: 'object',
            properties: {
              label: { type: 'string', description: PART_DESCRIPTIONS.label },
              text: { type: 'string', description: PART_DESCRIPTIONS.text },
              options: OPTIONS_SCHEMA,
              multiple: { type: 'boolean', description: PART_DESCRIPTIONS.multiple },
              allowText: { type: 'boolean', description: PART_DESCRIPTIONS.allowText },
            },
            required: ['label', 'text', 'options', 'multiple', 'allowText'],
            additionalProperties: false,
          },
        },
      },
      required: ['text', 'options', 'multiple', 'allowText'],
      additionalProperties: false,
    },
  },
  {
    name: SET_AR_CONFIG,
    description:
      '360 度 AR ページの設定を丸ごと渡して書き出す。サーバーが検証し、問題があればエラーの内容を返すので直して呼び直す。書き出すとユーザーの画面のプレビューが更新される。方向性を確認する途中で何度呼んでもよい。preset と features.ambient は省くと前の値が残る（周囲の演出を消すときは features.ambient に { "type": "none" } を書く。preset を変えた書き出しでは、features.ambient を省くと演出なしになる）。',
    input_schema: {
      type: 'object',
      properties: {
        title: {
          type: 'string',
          description: 'ページのタイトル（1〜40 文字。ブラウザのタブと一覧に出る）',
        },
        description: {
          type: 'string',
          description: 'ページの説明文（0〜200 文字。ページの情報として埋め込み、LP には出さない）',
        },
        background: {
          type: 'object',
          description:
            '背景。自動生成なら type "procedural"、ユーザーがアップロードした 360 度画像なら type "image" と file（アップロード時に伝えられた名前。例 "image-1.jpg"）だけ',
          properties: {
            type: { type: 'string', enum: ['procedural', 'image'] },
            file: { type: 'string', pattern: '^image-[1-9][0-9]*\\.(jpg|png)$' },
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
          description: 'オブジェクト（1〜12 個）。並べ方は layout で決める',
          items: {
            type: 'object',
            properties: {
              shape: { type: 'string', enum: [...OBJECT_SHAPES] },
              color: { type: 'string', description: '#RRGGBB' },
              label: {
                type: 'string',
                description: 'オブジェクトの上に出す名前（0〜12 文字）',
              },
              scale: { type: 'number', description: '大きさの倍率（0.2〜3、既定 1）' },
              height: {
                type: 'number',
                description: '目の高さからの高さ m（-2〜5）。省略すると配置の型の既定',
              },
              azimuth: {
                type: 'number',
                description:
                  '方角（度、0 以上 360 未満。0 が正面、90 が右）。layout が manual のときだけ必須、それ以外では書かない',
              },
              distance: {
                type: 'number',
                description:
                  '距離 m（1〜20）。layout が manual のときだけ必須、それ以外では書かない',
              },
              rotation: {
                type: 'object',
                description:
                  '向き（度、x・y・z それぞれ -180〜180、既定 0）。自転するときはこの向きから回る',
                properties: {
                  x: { type: 'number' },
                  y: { type: 'number' },
                  z: { type: 'number' },
                },
                required: ['x', 'y', 'z'],
              },
              spin: {
                type: 'boolean',
                description: '自転するか（既定 true）。false ならその向きで止まる',
              },
            },
            required: ['shape', 'color', 'label'],
          },
        },
        layout: {
          type: 'object',
          description:
            '配置の型。ring（周りに等間隔）/ arc（正面を中心に width 度の弧。30〜330）/ front（正面の 60 度の弧）/ scatter（seed の乱数でばらばら。0〜999999 の整数）/ manual（オブジェクトごとに azimuth と distance）。distance は manual 以外で共通の距離 m（1〜20）',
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
          description:
            'LP（開始画面）。部品（blocks）を上から順に並べて組む。体験の雰囲気に合わせて提案し、ユーザーの確認を取ってから決める',
          properties: {
            align: {
              type: 'string',
              enum: ['left', 'center'],
              description: '文字の揃え（左 / 中央）',
            },
            verticalPosition: {
              type: 'string',
              enum: ['top', 'center', 'bottom'],
              description: '部品のまとまりを置く縦の位置（上 / 中央 / 下）',
            },
            background: {
              type: 'object',
              description:
                '背景。solid（color 1 色）/ gradient（from から to への 2 色）/ blurredPanorama（360 度背景をぼかして敷く）/ image（アップロードした画像 file を敷き、dim で暗くする。file と dim は必須）',
              properties: {
                type: { type: 'string', enum: ['solid', 'gradient', 'blurredPanorama', 'image'] },
                color: { type: 'string', description: '#RRGGBB' },
                from: { type: 'string', description: '#RRGGBB' },
                to: { type: 'string', description: '#RRGGBB' },
                file: {
                  type: 'string',
                  description: 'アップロードした画像の名前（例 "image-2.jpg"）',
                },
                dim: {
                  type: 'number',
                  description: '画像を暗くする度合い（0〜0.8。文字を読みやすくする）',
                },
              },
              required: ['type'],
            },
            textColor: { type: 'string', description: '文字の色 #RRGGBB' },
            buttonColor: { type: 'string', description: 'ボタンの色 #RRGGBB' },
            buttonTextColor: { type: 'string', description: 'ボタンの文字の色 #RRGGBB' },
            font: {
              type: 'string',
              enum: ['gothic', 'mincho', 'rounded'],
              description: '書体（ゴシック / 明朝 / 丸ゴシック。端末に入っているものを使う）',
            },
            buttonRadius: {
              type: 'string',
              enum: ['square', 'rounded', 'pill'],
              description: 'ボタンの角（四角 / 角丸 / 丸）',
            },
            blocks: {
              type: 'array',
              description:
                '部品（1〜12 個、上から順）。開始ボタン（button）はちょうど 1 つ置く。開始ボタンを押すとセンサーとカメラの許可を求める',
              items: {
                type: 'object',
                description:
                  '種類ごとに括弧内の項目はすべて必須。image（file・width small / medium / full・rounded・alt 0〜60 文字）/ logo（file・alt）/ heading（text 1〜40 文字・size small / medium / large）/ text（text 1〜300 文字）/ list（items 1〜6 行、各 1〜60 文字）/ button（text 1〜20 文字）/ howTo（許可とドラッグ操作の説明）/ spacer（size small / medium / large）。file はアップロードした画像の名前で、LP の画像は 5 MB 以下・4096×4096 画素以下',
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
                  rounded: { type: 'boolean', description: '角を丸くするか' },
                  alt: { type: 'string', description: '画像の代わりの文（読み上げ用）' },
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
          description:
            '体験中の画面の部品。none（出さない）/ top（上）/ bottom（下）。体験に要るものだけ出す。センサー・カメラが使えないときの案内は常に下に出る',
          properties: {
            compass: {
              type: 'string',
              enum: ['none', 'top', 'bottom'],
              description: '方角の目盛り',
            },
            viewToggle: {
              type: 'string',
              enum: ['none', 'top', 'bottom'],
              description: 'カメラと 360 度背景の切り替え',
            },
            sound: {
              type: 'string',
              enum: ['none', 'top', 'bottom'],
              description: '音のオン・オフ。立体音響か花火が ON のときだけ出せる',
            },
            recenter: {
              type: 'string',
              enum: ['none', 'top', 'bottom'],
              description: '中央に戻って正面をそろえるボタン',
            },
            counter: {
              type: 'string',
              enum: ['none', 'top', 'bottom'],
              description: '見つけた数。見つけるゲームが ON のときだけ出せる',
            },
            reticle: {
              type: 'boolean',
              description: '画面中央の照準。見つけるゲームが ON のときだけ出せる',
            },
          },
          required: ['compass', 'viewToggle', 'sound', 'recenter', 'counter', 'reticle'],
        },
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
            ambient: {
              type: 'object',
              description:
                '周囲の演出（パーティクル）。1 種類だけ。type が none 以外のときは colors（#RRGGBB を 1〜3 個。粒ごとに均等に割り当てる）と amount（few 少なめ / normal ふつう / many 多め）が必須。none のときは colors と amount を書かない。花火とは併用できる',
              properties: {
                type: {
                  type: 'string',
                  enum: ['none', ...AMBIENT_TYPES],
                  description:
                    'none なし / snow 雪 / petals 桜の花びら / confetti 紙吹雪 / sparkle きらめき',
                },
                colors: {
                  type: 'array',
                  items: { type: 'string', description: '#RRGGBB' },
                  minItems: 1,
                  maxItems: 3,
                },
                amount: { type: 'string', enum: [...AMBIENT_AMOUNTS] },
              },
              required: ['type'],
            },
          },
          required: ['findGame', 'spatialAudio', 'fireworks', 'walking'],
        },
        preset: {
          type: 'string',
          enum: [...PRESET_IDS],
          description: 'どのプリセットから始めたか（ユーザーが選んだもの）',
        },
      },
      required: ['title', 'description', 'background', 'objects', 'layout', 'features', 'lp', 'ui'],
    },
  },
];

const OptionsInput = z
  .array(z.object({ label: z.string().min(1).max(40), value: z.string().min(1).max(40) }))
  .max(8);

export const QuestionInput = z.object({
  text: z.string().min(1).max(200),
  options: OptionsInput,
  multiple: z.boolean(),
  allowText: z.boolean(),
  image: z.boolean().optional(),
  purpose: z.enum(['lp', 'background']).optional().describe(PURPOSE_DESCRIPTION),
  questions: z
    .array(
      z.object({
        label: z.string().min(1).max(20).describe(PART_DESCRIPTIONS.label),
        text: z.string().trim().min(1).max(200).describe(PART_DESCRIPTIONS.text),
        options: OptionsInput.describe(PART_DESCRIPTIONS.options),
        multiple: z.boolean().describe(PART_DESCRIPTIONS.multiple),
        allowText: z.boolean().describe(PART_DESCRIPTIONS.allowText),
      }),
    )
    .min(2)
    .max(4)
    .optional()
    .describe(PART_DESCRIPTIONS.questions),
});

const answerable = (q: Pick<QuestionPart, 'options' | 'allowText'>) =>
  q.options.length > 0 || q.allowText;

/**
 * ask_user の入力を検証して質問にする。選択肢も記述欄も無い質問は答えられないので受け付けない（画像のカードを除く）。
 * まとめた質問の前置きに選択肢などが付いていたら、どちらに答えるのか分からないので受け付けない
 */
export function parseQuestion(id: string, input: unknown): Question | null {
  const result = QuestionInput.safeParse(input);
  if (!result.success) return null;
  const { text, options, multiple, allowText, image, purpose, questions } = result.data;
  if (questions !== undefined) {
    const plain =
      text.trim().length > 0 && options.length === 0 && !multiple && !allowText && image !== true;
    const labels = questions.map((q) => q.label.trim());
    if (!plain || !validLabels(labels) || !questions.every(answerable)) return null;
    const parts = questions.map(({ text, options, multiple, allowText }, i) => ({
      label: labels[i] as string,
      text,
      options,
      multiple,
      allowText,
    }));
    return { id, text, options: [], multiple: false, allowText: false, image: false, parts };
  }
  if (image === true) {
    // 用途で受け付ける上限が違うので、書き忘れは推し量らずに直させる
    if (purpose === undefined) return null;
    const skip = [{ ...SKIP_IMAGE }];
    return { id, text, options: skip, multiple: false, allowText: false, image, purpose };
  }
  if (!answerable({ options, allowText })) return null;
  return { id, text, options, multiple, allowText, image: false };
}
