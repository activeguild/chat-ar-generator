import { PRESETS } from '../ar360/presets';
import type { Question } from '../projects/types';

// @a2ui/web_core の basic カタログ（v1.0）の ID。画面側は同じカタログで描画する
export const BASIC_CATALOG_ID = 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json';

/** 画像のカードの選択肢。答えると formatAnswer がこのラベルを回答にする */
export const SKIP_IMAGE = { label: '画像を使わない', value: 'skip' } as const;

export const surfaceIdFor = (question: Question) => `q-${question.id}`;

type Component = { id: string; component: string; [key: string]: unknown };

/** 質問を A2UI v1.0 のメッセージ（サーフェスの作成・部品・データ）にする */
export function buildQuestionMessages(question: Question) {
  const surfaceId = surfaceIdFor(question);
  const parts: Component[] = [{ id: 'text', component: 'Text', text: question.text }];
  if (question.options.length > 0) {
    parts.push({
      id: 'choices',
      component: 'ChoicePicker',
      variant: question.multiple ? 'multipleSelection' : 'mutuallyExclusive',
      displayStyle: 'chips',
      options: question.options,
      value: { '@path': '/choices' },
    });
  }
  // プリセットを選ぶ質問には、元にした事例をこちらで添える。Claude の文（200 文字・選択肢 40 文字）に
  // 任せると、返答によって事例が付いたり付かなかったりするため
  const presets = question.options.flatMap((o) => PRESETS.filter((p) => p.id === o.value));
  if (presets.length > 0) {
    parts.push({
      id: 'examples',
      component: 'Text',
      text: ['元にした事例', ...presets.map((p) => `- ${p.label}: ${p.examples}`)].join('\n'),
    });
  }
  if (question.allowText) {
    parts.push({
      id: 'free',
      component: 'TextField',
      label: '自由に書く（任意）',
      variant: 'longText',
      value: { '@path': '/text' },
    });
  }
  const components: Component[] = [
    { id: 'root', component: 'Column', children: [...parts.map((p) => p.id), 'submit'] },
    ...parts,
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
            questionId: question.id,
            choices: { '@path': '/choices' },
            text: { '@path': '/text' },
          },
        },
      },
    },
  ];
  return [
    { version: '1.0' as const, createSurface: { surfaceId, catalogId: BASIC_CATALOG_ID } },
    { version: '1.0' as const, updateComponents: { surfaceId, components } },
    {
      version: '1.0' as const,
      updateDataModel: { surfaceId, path: '/', value: { choices: [], text: '' } },
    },
  ];
}

export type Answer = { questionId: string; choices: string[]; text: string };

/** A2UI の送信ボタンのアクションから回答を取り出す */
export function answerFromAction(action: {
  name: string;
  context: Record<string, unknown>;
}): Answer | null {
  const { questionId, choices, text } = action.context;
  if (action.name !== 'answer' || typeof questionId !== 'string') return null;
  return {
    questionId,
    choices: Array.isArray(choices) ? choices.filter((c) => typeof c === 'string') : [],
    text: typeof text === 'string' ? text.trim() : '',
  };
}

/** 質問の自由記述の上限（画面の記述欄も同じ） */
export const MAX_ANSWER_TEXT = 2000;

export const ANSWER_MESSAGES = {
  shape: '回答の形が正しくありません',
  empty: '選択肢を選ぶか、自由に書いてください',
  tooLong: '2000 文字以内で書いてください',
} as const;

export type FormattedAnswer = { ok: true; text: string } | { ok: false; error: string };

/**
 * 回答を人が読める 1 行にする（チャットの吹き出しと Claude への返答に使う）。
 * 画面からは送れない形（質問に無い選択肢・単一選択への複数の選択・自由記述できない質問への記述）は断る
 */
export function formatAnswer(
  question: Question,
  answer: Pick<Answer, 'choices' | 'text'>,
): FormattedAnswer {
  const text = answer.text.trim();
  if (text.length > MAX_ANSWER_TEXT) return { ok: false, error: ANSWER_MESSAGES.tooLong };
  const options = answer.choices.map((value) => question.options.find((o) => o.value === value));
  const shapeError =
    options.some((o) => o === undefined) ||
    new Set(answer.choices).size !== answer.choices.length ||
    (!question.multiple && answer.choices.length > 1) ||
    (!question.allowText && text.length > 0);
  if (shapeError) return { ok: false, error: ANSWER_MESSAGES.shape };
  const labels = options.map((o) => o?.label).join('、');
  const parts = [labels, text].filter((p) => p.length > 0);
  if (parts.length === 0) return { ok: false, error: ANSWER_MESSAGES.empty };
  return { ok: true, text: parts.join(' / ') };
}
