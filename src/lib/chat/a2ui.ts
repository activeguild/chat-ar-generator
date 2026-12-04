import type { Question } from '../projects/types';

// @a2ui/web_core の basic カタログ（v1.0）の ID。画面側は同じカタログで描画する
export const BASIC_CATALOG_ID = 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json';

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

/** 回答を人が読める 1 行にする（チャットの吹き出しと Claude への返答に使う） */
export function formatAnswer(
  question: Question,
  answer: Pick<Answer, 'choices' | 'text'>,
): string | null {
  const labels = answer.choices.map(
    (value) => question.options.find((o) => o.value === value)?.label ?? value,
  );
  const parts = [labels.join('、'), answer.text].filter((p) => p.length > 0);
  return parts.length > 0 ? parts.join(' / ') : null;
}
