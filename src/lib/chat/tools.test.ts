import { describe, expect, it } from 'vitest';
import { OBJECT_SHAPES } from '../ar360/config';
import { START_MESSAGE, SYSTEM_PROMPT } from './prompt';
import { ASK_USER, parseQuestion, SET_AR_CONFIG, TOOLS } from './tools';

describe('TOOLS', () => {
  it('質問と設定の 2 つのツールを出す', () => {
    expect(TOOLS.map((t) => t.name)).toEqual([ASK_USER, SET_AR_CONFIG]);
    expect(ASK_USER).toBe('ask_user');
    expect(SET_AR_CONFIG).toBe('set_ar_config');
  });

  it('ask_user は質問文・選択肢・複数選択・自由記述をすべて必須にする', () => {
    const ask = TOOLS[0];
    expect(ask?.input_schema.required).toEqual(['text', 'options', 'multiple', 'allowText']);
    expect(ask?.input_schema.additionalProperties).toBe(false);
  });

  it('set_ar_config の形は検証の範囲（形の種類・必須項目）と合っている', () => {
    const schema = TOOLS[1]?.input_schema as {
      required: string[];
      properties: { objects: { items: { properties: { shape: { enum: string[] } } } } };
    };
    expect(schema.required).toEqual([
      'title',
      'description',
      'background',
      'objects',
      'layout',
      'features',
      'lp',
      'ui',
    ]);
    expect(schema.properties.objects.items.properties.shape.enum).toEqual([...OBJECT_SHAPES]);
  });

  // Claude に渡すツールの定義そのもの。説明文の範囲（文字数・個数・数値）は設定の検証と同じにする
  it('ツールの定義（説明文・範囲・必須項目）が仕様どおり', () => {
    expect(TOOLS).toEqual([
      {
        name: 'ask_user',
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
        name: 'set_ar_config',
        description:
          '360 度 AR ページの設定を丸ごと渡して書き出す。サーバーが検証し、問題があればエラーの内容を返すので直して呼び直す。書き出すとユーザーの画面のプレビューが更新される。方向性を確認する途中で何度呼んでもよい。',
        input_schema: {
          type: 'object',
          properties: {
            title: {
              type: 'string',
              description: 'ページのタイトル（1〜40 文字。ブラウザのタブと一覧に出る）',
            },
            description: {
              type: 'string',
              description:
                'ページの説明文（0〜200 文字。ページの情報として埋め込み、LP には出さない）',
            },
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
                  properties: {
                    top: { type: 'string', description: '#RRGGBB' },
                    middle: { type: 'string', description: '#RRGGBB' },
                    horizon: { type: 'string', description: '#RRGGBB' },
                  },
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
                  properties: {
                    far: { type: 'string', description: '#RRGGBB' },
                    near: { type: 'string', description: '#RRGGBB' },
                  },
                },
                ground: { type: 'string', description: '地面の色 #RRGGBB' },
                gridLine: { type: 'string', description: '地面の線の色 #RRGGBB' },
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
                'LP（開始画面）。体験の雰囲気に合わせて提案し、ユーザーの確認を取ってから決める',
              properties: {
                layout: {
                  type: 'string',
                  enum: ['center', 'bottom', 'left'],
                  description: '文言とボタンの置き方（中央 / 下寄せ / 左寄せ）',
                },
                background: {
                  type: 'object',
                  description:
                    '背景。solid（color 1 色）/ gradient（from から to への 2 色）/ blurredPanorama（360 度背景をぼかして敷く）',
                  properties: {
                    type: { type: 'string', enum: ['solid', 'gradient', 'blurredPanorama'] },
                    color: { type: 'string', description: '#RRGGBB' },
                    from: { type: 'string', description: '#RRGGBB' },
                    to: { type: 'string', description: '#RRGGBB' },
                  },
                  required: ['type'],
                },
                textColor: { type: 'string', description: '文字の色 #RRGGBB' },
                buttonColor: { type: 'string', description: 'ボタンの色 #RRGGBB' },
                buttonTextColor: { type: 'string', description: 'ボタンの文字の色 #RRGGBB' },
                heading: { type: 'string', description: '見出し（1〜40 文字）' },
                body: { type: 'string', description: '本文（0〜200 文字）' },
                button: {
                  type: 'string',
                  description:
                    '開始ボタンの文言（1〜20 文字）。押すとセンサーとカメラの許可を求める',
                },
                showHowTo: {
                  type: 'boolean',
                  description: '許可とドラッグ操作の説明を出すか',
                },
              },
              required: [
                'layout',
                'background',
                'textColor',
                'buttonColor',
                'buttonTextColor',
                'heading',
                'body',
                'button',
                'showHowTo',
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
                fireworks: {
                  type: 'boolean',
                  description: '空をタップすると花火、全部見つけると連発',
                },
                walking: { type: 'boolean', description: '歩数（PC は W・S キー）で前後に移動' },
              },
              required: ['findGame', 'spatialAudio', 'fireworks', 'walking'],
            },
          },
          required: [
            'title',
            'description',
            'background',
            'objects',
            'layout',
            'features',
            'lp',
            'ui',
          ],
        },
      },
    ]);
  });
});

describe('prompt', () => {
  it('アセットの方向性をプレビューで確認してから進めるよう指示する', () => {
    expect(SYSTEM_PROMPT).toContain(
      '方向性を言葉で提案し、set_ar_config で書き出してプレビューを見てもらい',
    );
    expect(SYSTEM_PROMPT).toContain('360 度画像を添付');
    expect(SYSTEM_PROMPT).toContain(
      '3. 背景・オブジェクト・並べ方・LP・体験中の画面は、それぞれ**方向性を言葉で提案し',
    );
  });

  it('LP・並べ方・画面の部品は決まった形を押しつけず、体験の目的から提案させる', () => {
    expect(SYSTEM_PROMPT).toContain(
      'LP のデザイン、オブジェクトの並べ方、体験中の画面の部品は決まった形が無く、ユーザーの体験の目的に合わせて一から提案して決めます。',
    );
    expect(SYSTEM_PROMPT).toContain('全部を順に聞かず、体験の目的に合うものだけ提案する');
    expect(SYSTEM_PROMPT).toContain('体験に要るものだけ出す');
    expect(SYSTEM_PROMPT).not.toContain('ぐるっと囲むように');
    expect(START_MESSAGE).toBe('360 度 AR のページを作りたいです。ヒアリングを始めてください。');
  });
});

describe('parseQuestion', () => {
  const input = {
    text: '時間帯は？',
    options: [{ label: '夜', value: 'night' }],
    multiple: false,
    allowText: true,
  };

  it('ツールの入力を質問にする', () => {
    expect(parseQuestion('toolu_1', input)).toEqual({ id: 'toolu_1', ...input });
  });

  it('選択肢が無くても自由記述があればよい', () => {
    expect(parseQuestion('t', { ...input, options: [] })?.options).toEqual([]);
    expect(parseQuestion('t', { ...input, allowText: false })?.allowText).toBe(false);
  });

  it('答えようのない質問・範囲外の値は null', () => {
    expect(parseQuestion('t', { ...input, options: [], allowText: false })).toBeNull();
    expect(parseQuestion('t', { ...input, text: '' })).toBeNull();
    expect(parseQuestion('t', { ...input, text: 'あ'.repeat(201) })).toBeNull();
    expect(parseQuestion('t', { ...input, text: 'あ'.repeat(200) })).not.toBeNull();
    const nine = Array.from({ length: 9 }, (_, i) => ({ label: `${i}`, value: `${i}` }));
    expect(parseQuestion('t', { ...input, options: nine })).toBeNull();
    expect(parseQuestion('t', { ...input, options: nine.slice(1) })).not.toBeNull();
    expect(parseQuestion('t', { ...input, options: [{ label: '', value: 'a' }] })).toBeNull();
    expect(parseQuestion('t', { ...input, options: [{ label: 'a', value: '' }] })).toBeNull();
    expect(
      parseQuestion('t', { ...input, options: [{ label: 'a'.repeat(41), value: 'a' }] }),
    ).toBeNull();
    expect(
      parseQuestion('t', { ...input, options: [{ label: 'a', value: 'a'.repeat(41) }] }),
    ).toBeNull();
    expect(
      parseQuestion('t', { ...input, options: [{ label: 'a'.repeat(40), value: 'a'.repeat(40) }] }),
    ).not.toBeNull();
    expect(parseQuestion('t', { ...input, multiple: 'no' })).toBeNull();
    expect(parseQuestion('t', null)).toBeNull();
  });
});
