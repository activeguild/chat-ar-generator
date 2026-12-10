import { MessageProcessor } from '@a2ui/web_core';
import { basicCatalog } from '@a2ui/web_core/catalogs/basic/v1';
import { describe, expect, it } from 'vitest';
import { PRESETS } from '../ar360/presets';
import type { Question } from '../projects/types';
import {
  ANSWER_MESSAGES,
  answerFromAction,
  buildQuestionMessages,
  formatAnswer,
  MAX_ANSWER_TEXT,
  SKIP_IMAGE,
  surfaceIdFor,
} from './a2ui';

const question: Question = {
  id: 'toolu_01',
  text: '背景の時間帯は？',
  options: [
    { label: '夜', value: 'night' },
    { label: '夕方', value: 'dusk' },
  ],
  multiple: false,
  allowText: true,
  image: false,
};

describe('buildQuestionMessages', () => {
  it('A2UI v1.0 の basic カタログで処理できる', () => {
    const processor = new MessageProcessor([basicCatalog]);
    expect(() => processor.processMessages(buildQuestionMessages(question))).not.toThrow();
    const surface = processor.model.getSurface(surfaceIdFor(question));
    expect(surface?.catalog.id).toBe(basicCatalog.id);
    expect(surface?.dataModel.get('/')).toEqual({ choices: [], text: '' });
  });

  it('質問文・選択肢・自由記述欄・送信ボタンを並べる', () => {
    const [, update] = buildQuestionMessages(question);
    expect(update).toEqual({
      version: '1.0',
      updateComponents: {
        surfaceId: 'q-toolu_01',
        components: [
          { id: 'root', component: 'Column', children: ['text', 'choices', 'free', 'submit'] },
          { id: 'text', component: 'Text', text: '背景の時間帯は？' },
          {
            id: 'choices',
            component: 'ChoicePicker',
            variant: 'mutuallyExclusive',
            displayStyle: 'chips',
            options: [
              { label: '夜', value: 'night' },
              { label: '夕方', value: 'dusk' },
            ],
            value: { '@path': '/choices' },
          },
          {
            id: 'free',
            component: 'TextField',
            label: '自由に書く（任意）',
            variant: 'longText',
            value: { '@path': '/text' },
          },
          { id: 'submitLabel', component: 'Text', text: '送信' },
          {
            id: 'submit',
            component: 'Button',
            child: 'submitLabel',
            variant: 'primary',
            action: {
              event: {
                name: 'answer',
                context: {
                  questionId: 'toolu_01',
                  choices: { '@path': '/choices' },
                  text: { '@path': '/text' },
                },
              },
            },
          },
        ],
      },
    });
  });

  it('複数選択なら multipleSelection、選択肢が無ければ選択欄を出さない', () => {
    const multi = buildQuestionMessages({ ...question, multiple: true })[1];
    expect(JSON.stringify(multi)).toContain('"variant":"multipleSelection"');
    const noOptions = buildQuestionMessages({ ...question, options: [] })[1];
    expect(JSON.stringify(noOptions)).toContain('"children":["text","free","submit"]');
  });

  it('プリセットの選択肢には、元にした事例を選択肢の下に添える（R23）', () => {
    const presets: Question = {
      ...question,
      text: '出発点を選んでください',
      options: [
        { label: '季節の風景：雪が舞う冬の景色', value: 'seasonal' },
        { label: '宝探し：会場で隠れたものを探す', value: 'treasureHunt' },
        { label: 'ほかの形で', value: 'other' },
      ],
    };
    const update = buildQuestionMessages(presets)[1] as {
      updateComponents: {
        components: { id: string; component: string; text?: string; children?: string[] }[];
      };
    };
    const { components } = update.updateComponents;
    expect(components.find((c) => c.id === 'root')?.children).toEqual([
      'text',
      'choices',
      'examples',
      'free',
      'submit',
    ]);
    const seasonal = PRESETS.find((p) => p.id === 'seasonal');
    const hunt = PRESETS.find((p) => p.id === 'treasureHunt');
    expect(components.find((c) => c.id === 'examples')).toEqual({
      id: 'examples',
      component: 'Text',
      text: `元にした事例\n- 季節の風景: ${seasonal?.examples}\n- 宝探し: ${hunt?.examples}`,
    });
  });

  it('プリセットの選択肢が無ければ事例を出さない', () => {
    expect(JSON.stringify(buildQuestionMessages(question)[1])).not.toContain('元にした事例');
  });

  it('自由記述を許さないなら記述欄を出さない', () => {
    const update = buildQuestionMessages({ ...question, allowText: false })[1];
    expect(JSON.stringify(update)).toContain('"children":["text","choices","submit"]');
    expect(JSON.stringify(update)).not.toContain('TextField');
  });

  it('サーフェスを作り、データの初期値を入れる', () => {
    const [create, , data] = buildQuestionMessages(question);
    expect(create).toEqual({
      version: '1.0',
      createSurface: { surfaceId: 'q-toolu_01', catalogId: basicCatalog.id },
    });
    expect(data).toEqual({
      version: '1.0',
      updateDataModel: { surfaceId: 'q-toolu_01', path: '/', value: { choices: [], text: '' } },
    });
  });
});

describe('answerFromAction', () => {
  it('送信のアクションから回答を取り出す', () => {
    expect(
      answerFromAction({
        name: 'answer',
        context: { questionId: 'toolu_01', choices: ['night'], text: ' 星も ' },
      }),
    ).toEqual({ questionId: 'toolu_01', choices: ['night'], text: '星も' });
  });

  it('他のアクション・形の崩れた値は null', () => {
    expect(answerFromAction({ name: 'other', context: { questionId: 'a' } })).toBeNull();
    expect(answerFromAction({ name: 'answer', context: {} })).toBeNull();
    expect(answerFromAction({ name: 'answer', context: { questionId: 1 } })).toBeNull();
  });

  it('選択と記述が欠けていても空として扱う', () => {
    expect(
      answerFromAction({ name: 'answer', context: { questionId: 'q', choices: [1, 'a'] } }),
    ).toEqual({ questionId: 'q', choices: ['a'], text: '' });
    expect(
      answerFromAction({ name: 'answer', context: { questionId: 'q', choices: 'a', text: 3 } }),
    ).toEqual({ questionId: 'q', choices: [], text: '' });
  });
});

describe('formatAnswer', () => {
  const multiple = { ...question, multiple: true };
  const ok = (text: string) => ({ ok: true, text });
  const shape = { ok: false, error: '回答の形が正しくありません' };

  it('選んだ選択肢のラベルと記述をつなぐ', () => {
    expect(formatAnswer(multiple, { choices: ['night', 'dusk'], text: '星も' })).toEqual(
      ok('夜、夕方 / 星も'),
    );
    expect(formatAnswer(question, { choices: ['night'], text: '' })).toEqual(ok('夜'));
    expect(formatAnswer(question, { choices: [], text: ' 森の中 ' })).toEqual(ok('森の中'));
  });

  it.each([
    ['質問に無い選択肢', question, ['x']],
    ['単一選択に 2 つ', question, ['night', 'dusk']],
    ['同じ選択肢を 2 回', multiple, ['night', 'night']],
  ])('%s は形の誤り', (_label, q, choices) => {
    expect(formatAnswer(q, { choices, text: '' })).toEqual(shape);
  });

  it('自由記述できない質問への記述は形の誤り（空白だけなら記述なしとみなす）', () => {
    const noText = { ...question, allowText: false };
    expect(formatAnswer(noText, { choices: ['night'], text: '星' })).toEqual(shape);
    expect(formatAnswer(noText, { choices: ['night'], text: '  ' })).toEqual(ok('夜'));
  });

  it('記述は前後の空白を除いて 2000 文字まで', () => {
    const tooLong = { ok: false, error: '2000 文字以内で書いてください' };
    expect(MAX_ANSWER_TEXT).toBe(2000);
    expect(formatAnswer(question, { choices: [], text: 'あ'.repeat(2000) })).toEqual(
      ok('あ'.repeat(2000)),
    );
    expect(formatAnswer(question, { choices: [], text: ` ${'あ'.repeat(2000)} ` })).toEqual(
      ok('あ'.repeat(2000)),
    );
    expect(formatAnswer(question, { choices: [], text: 'あ'.repeat(2001) })).toEqual(tooLong);
  });

  it('41 文字以上・9 個以上の選択肢も、質問に無い選択肢として形の誤り', () => {
    const many = Array.from({ length: 9 }, (_, i) => `v${i}`);
    expect(formatAnswer(multiple, { choices: ['x'.repeat(41)], text: '' })).toEqual(shape);
    expect(formatAnswer(multiple, { choices: many, text: '' })).toEqual(shape);
  });

  it('何も選ばず、記述が無いか空白だけなら断る', () => {
    const empty = { ok: false, error: '選択肢を選ぶか、自由に書いてください' };
    expect(ANSWER_MESSAGES).toEqual({
      shape: '回答の形が正しくありません',
      empty: '選択肢を選ぶか、自由に書いてください',
      tooLong: '2000 文字以内で書いてください',
    });
    expect(formatAnswer(question, { choices: [], text: '' })).toEqual(empty);
    expect(formatAnswer(question, { choices: [], text: ' \n ' })).toEqual(empty);
  });
});

describe('画像のカード', () => {
  it('「画像を使わない」を選ぶと、そのラベルを回答にする', () => {
    expect(SKIP_IMAGE).toEqual({ label: '画像を使わない', value: 'skip' });
    const card: Question = {
      ...question,
      options: [{ ...SKIP_IMAGE }],
      allowText: false,
      image: true,
    };
    expect(formatAnswer(card, { choices: ['skip'], text: '' })).toEqual({
      ok: true,
      text: '画像を使わない',
    });
  });
});
