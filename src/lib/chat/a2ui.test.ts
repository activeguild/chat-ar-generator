import { DataContext, MessageProcessor } from '@a2ui/web_core';
import { basicCatalog } from '@a2ui/web_core/catalogs/basic/v1';
import { describe, expect, it } from 'vitest';
import { PRESETS } from '../ar360/presets';
import type { Question, QuestionPart } from '../projects/types';
import {
  ANSWER_MESSAGES,
  answerFromAction,
  answerNote,
  BASIC_CATALOG_ID,
  buildQuestionMessages,
  formatAnswer,
  MAX_ANSWER_TEXT,
  SAMPLE_CHOICES_CATALOG_ID,
  SKIP_IMAGE,
  sampleAnswerNote,
  skipOption,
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

  it('プリセットの選択肢だけの質問でも、元にした事例を添えない（R24・決定 133）', () => {
    const presets: Question = {
      ...question,
      text: '出発点を選んでください',
      options: [
        { label: '季節の風景：雪が舞う冬の景色', value: 'preset-seasonal' },
        { label: '宝探し：会場で隠れたものを探す', value: 'preset-treasureHunt' },
      ],
    };
    const update = buildQuestionMessages(presets)[1] as {
      updateComponents: { components: { id: string; children?: string[] }[] };
    };
    const { components } = update.updateComponents;
    expect(components.find((c) => c.id === 'root')?.children).toEqual([
      'text',
      'choices',
      'free',
      'submit',
    ]);
    expect(JSON.stringify(update)).not.toContain('元にした事例');
    const seasonal = PRESETS.find((p) => p.id === 'seasonal');
    expect(seasonal?.examples).toEqual(expect.any(String));
    expect(JSON.stringify(update)).not.toContain(String(seasonal?.examples));
  });

  describe('景色を選ぶ質問（scene-choice-samples.md）', () => {
    const options = [
      { label: '昼の海辺', value: 'beach-day' },
      { label: 'おまかせ', value: 'any' },
    ];
    const messages = (q: Question) => JSON.stringify(buildQuestionMessages(q));

    it('景色の選択肢にだけ見本の画像を付けた選択肢を、見本つきのカタログで出す', () => {
      const [create, update] = buildQuestionMessages({ ...question, options });
      expect(create).toEqual({
        version: '1.0',
        createSurface: { surfaceId: 'q-toolu_01', catalogId: SAMPLE_CHOICES_CATALOG_ID },
      });
      const { components } = (update as { updateComponents: { components: { id: string }[] } })
        .updateComponents;
      expect(components[0]).toMatchObject({ children: ['text', 'choices', 'free', 'submit'] });
      expect(components.find((c) => c.id === 'choices')).toEqual({
        id: 'choices',
        component: 'SampleChoices',
        options: [
          { label: '昼の海辺', value: 'beach-day', image: '/scenes/beach-day.jpg' },
          { label: 'おまかせ', value: 'any' },
        ],
        multiple: false,
        value: { '@path': '/choices' },
      });
      expect(messages({ ...question, options, multiple: true })).toContain('"multiple":true');
    });

    it('まとめた質問では、値が景色の id でも画像を付けない', () => {
      const part = {
        label: '用途',
        text: 'どこで使いますか',
        options: [{ label: '教室', value: 'classroom' }],
        multiple: false,
        allowText: true,
      };
      const text = messages({
        ...question,
        options: [],
        allowText: false,
        parts: [part, { ...part, label: '雰囲気' }],
      });
      expect(text).toContain('"component":"ChoicePicker"');
      expect(text).not.toContain('SampleChoices');
      expect(text).toContain(basicCatalog.id);
    });
  });

  describe('周囲の演出を選ぶ質問（ambient-choice-samples.md）', () => {
    const snow = { label: '雪：冬の景色に', value: 'particle-snow' };
    const fog = { label: '霧', value: 'particle-fog' };

    it('演出の選択肢にだけ見本の画像を付けた選択肢を、見本つきのカタログで出す', () => {
      const [create, update] = buildQuestionMessages({
        ...question,
        options: [
          { ...snow, colors: ['#BFE3FF'] },
          { label: 'ランタン', value: 'particle-lanterns' },
          fog,
        ],
      });
      expect(create).toMatchObject({ createSurface: { catalogId: SAMPLE_CHOICES_CATALOG_ID } });
      const { components } = (update as { updateComponents: { components: { id: string }[] } })
        .updateComponents;
      expect(components.find((c) => c.id === 'choices')).toEqual({
        id: 'choices',
        component: 'SampleChoices',
        multiple: false,
        value: { '@path': '/choices' },
        options: [
          { ...snow, image: '/ambients/snow.jpg', colors: ['#BFE3FF'] },
          { label: 'ランタン', value: 'particle-lanterns', image: '/ambients/lanterns.jpg' },
          fog,
        ],
      });
    });

    it('前置きの無い値・無い演出の値だけの質問と、まとめた質問は、いままでどおりのチップ', () => {
      const part = {
        label: '機能',
        text: 'どれ',
        options: [snow],
        multiple: false,
        allowText: true,
      };
      for (const q of [
        { ...question, options: [{ ...snow, value: 'snow' }] },
        { ...question, options: [fog, { label: 'なし', value: 'particle-none' }] },
        { ...question, options: [], allowText: false, parts: [part, { ...part, label: '色' }] },
      ]) {
        const text = JSON.stringify(buildQuestionMessages(q));
        expect(text).toContain('"component":"ChoicePicker"');
        expect(text).not.toContain('/ambients/');
      }
    });
  });

  describe('LP の背景の模様を選ぶ質問（pattern-choice-samples.md）', () => {
    const waves = { label: '青海波：和の落ち着きに', value: 'pattern-waves' };
    const any = { label: 'おまかせ', value: 'any' };

    it('模様の選択肢にだけ見本の画像を付けた選択肢を、見本つきのカタログで出す', () => {
      const [create, update] = buildQuestionMessages({ ...question, options: [waves, any] });
      expect(create).toMatchObject({ createSurface: { catalogId: SAMPLE_CHOICES_CATALOG_ID } });
      const { components } = (update as { updateComponents: { components: { id: string }[] } })
        .updateComponents;
      expect(components.find((c) => c.id === 'choices')).toEqual({
        id: 'choices',
        component: 'SampleChoices',
        multiple: false,
        value: { '@path': '/choices' },
        options: [{ ...waves, image: '/patterns/waves.jpg' }, any],
      });
    });

    it('同じ名前の周囲の演出（紙吹雪）と、画像を取り違えない', () => {
      const text = JSON.stringify(
        buildQuestionMessages({
          ...question,
          options: [
            { label: '模様', value: 'pattern-confetti' },
            { label: '演出', value: 'particle-confetti' },
          ],
        }),
      );
      expect(text).toContain('"value":"pattern-confetti","image":"/patterns/confetti.jpg"');
      expect(text).toContain('"value":"particle-confetti","image":"/ambients/confetti.jpg"');
    });

    it('前置きの無い値・無い模様の値だけの質問と、まとめた質問は、いままでどおりのチップ', () => {
      const part = {
        label: '模様',
        text: 'どれ',
        options: [waves],
        multiple: false,
        allowText: true,
      };
      for (const q of [
        { ...question, options: [{ ...waves, value: 'waves' }] },
        { ...question, options: [any, { label: 'なし', value: 'pattern-none' }] },
        { ...question, options: [], allowText: false, parts: [part, { ...part, label: '色' }] },
      ]) {
        const text = JSON.stringify(buildQuestionMessages(q));
        expect(text).toContain('"component":"ChoicePicker"');
        expect(text).not.toContain('/patterns/');
      }
    });
  });

  describe('写真の枠を選ぶ質問（photo-frame-choice-samples.md）', () => {
    const sakura = { label: '桜のふち：お花見の記念に', value: 'frame-sakura' };
    const any = { label: 'おまかせ', value: 'any' };

    it('枠の選択肢にだけ見本の画像を付けた選択肢を、見本つきのカタログで出す', () => {
      const [create, update] = buildQuestionMessages({ ...question, options: [sakura, any] });
      expect(create).toMatchObject({ createSurface: { catalogId: SAMPLE_CHOICES_CATALOG_ID } });
      const { components } = (update as { updateComponents: { components: { id: string }[] } })
        .updateComponents;
      expect(components.find((c) => c.id === 'choices')).toEqual({
        id: 'choices',
        component: 'SampleChoices',
        multiple: false,
        value: { '@path': '/choices' },
        options: [{ ...sakura, image: '/photo-frames/sakura.jpg' }, any],
      });
    });

    it('同じ名前の模様・周囲の演出（星）と、画像を取り違えない', () => {
      const options = ['frame-stars', 'pattern-stars', 'particle-stars'].map((value) => ({
        label: '星',
        value,
      }));
      const text = JSON.stringify(buildQuestionMessages({ ...question, options }));
      expect(text).toContain('"value":"frame-stars","image":"/photo-frames/stars.jpg"');
      expect(text).toContain('"value":"pattern-stars","image":"/patterns/stars.jpg"');
      expect(text).toContain('"value":"particle-stars","image":"/ambients/stars.jpg"');
    });

    it('紅葉・ハロウィン・青海波・風船にも見本が付き、青海波の模様（pattern-waves）と取り違えない（photo-frame-occasions.md の R4）', () => {
      const values = [
        'frame-maple',
        'frame-halloween',
        'frame-seigaiha',
        'frame-balloons',
        'pattern-waves',
      ];
      const options = values.map((value) => ({ label: '見本', value }));
      const text = JSON.stringify(buildQuestionMessages({ ...question, options }));
      for (const frame of ['maple', 'halloween', 'seigaiha', 'balloons']) {
        expect(text).toContain(`"value":"frame-${frame}","image":"/photo-frames/${frame}.jpg"`);
      }
      expect(text).toContain('"value":"pattern-waves","image":"/patterns/waves.jpg"');
    });

    it('前置きの無い値・無い枠の値だけの質問と、まとめた質問は、いままでどおりのチップ', () => {
      const part = {
        label: '枠',
        text: 'どれ',
        options: [sakura],
        multiple: false,
        allowText: true,
      };
      for (const q of [
        { ...question, options: [{ ...sakura, value: 'sakura' }] },
        { ...question, options: [any, { label: 'なし', value: 'frame-none' }] },
        { ...question, options: [{ label: 'ハート', value: 'frame-heart' }] },
        { ...question, options: [], allowText: false, parts: [part, { ...part, label: '色' }] },
      ]) {
        const text = JSON.stringify(buildQuestionMessages(q));
        expect(text).toContain('"component":"ChoicePicker"');
        expect(text).not.toContain('/photo-frames/');
      }
    });
  });

  describe('並べ方を選ぶ質問（layout-choice-samples.md）', () => {
    const ring = { label: '周りを一周：見回せる', value: 'layout-ring' };
    const any = { label: 'おまかせ', value: 'any' };

    it('並べ方の選択肢にだけ見本の画像を付けた選択肢を、見本つきのカタログで出す', () => {
      const [create, update] = buildQuestionMessages({ ...question, options: [ring, any] });
      expect(create).toMatchObject({ createSurface: { catalogId: SAMPLE_CHOICES_CATALOG_ID } });
      const { components } = (update as { updateComponents: { components: { id: string }[] } })
        .updateComponents;
      expect(components.find((c) => c.id === 'choices')).toEqual({
        id: 'choices',
        component: 'SampleChoices',
        multiple: false,
        value: { '@path': '/choices' },
        options: [{ ...ring, image: '/layouts/ring.jpg' }, any],
      });
    });

    it('見本の無い並べ方（1 つずつ場所を決める）は、同じ格子に文だけで出す', () => {
      const manual = { label: '1 つずつ場所を決める', value: 'layout-manual' };
      const [, update] = buildQuestionMessages({ ...question, options: [ring, manual] });
      const { components } = (update as { updateComponents: { components: { id: string }[] } })
        .updateComponents;
      expect(components.find((c) => c.id === 'choices')).toMatchObject({
        component: 'SampleChoices',
        options: [{ ...ring, image: '/layouts/ring.jpg' }, manual],
      });
    });

    it('前置きの無い値・無い型・見本の無い型だけの質問と、まとめた質問は、いままでどおりのチップ', () => {
      const part = {
        label: '並べ方',
        text: 'どれ',
        options: [ring],
        multiple: false,
        allowText: true,
      };
      for (const q of [
        { ...question, options: [{ ...ring, value: 'ring' }] },
        { ...question, options: [any, { label: '手で置く', value: 'layout-manual' }] },
        { ...question, options: [{ label: '棚', value: 'layout-shelf' }] },
        { ...question, options: [], allowText: false, parts: [part, { ...part, label: '色' }] },
      ]) {
        const text = JSON.stringify(buildQuestionMessages(q));
        expect(text).toContain('"component":"ChoicePicker"');
        expect(text).not.toContain('/layouts/');
      }
    });
  });

  describe('物の登場のしかたを選ぶ質問（entrance-choice-samples.md）', () => {
    const drop = { label: '空から降ってくる', value: 'entrance-drop' };
    const spin = { label: '回りながら現れる', value: 'appear-spin' };
    const any = { label: 'おまかせ', value: 'any' };

    it('登場の選択肢にだけ動かすための値を付けて、見本つきのカタログで出す（R1）', () => {
      const [create, update] = buildQuestionMessages({ ...question, options: [drop, spin, any] });
      expect(create).toMatchObject({ createSurface: { catalogId: SAMPLE_CHOICES_CATALOG_ID } });
      const { components } = (update as { updateComponents: { components: { id: string }[] } })
        .updateComponents;
      expect(components.find((c) => c.id === 'choices')).toMatchObject({
        component: 'SampleChoices',
        options: [
          { ...drop, entrance: 'entrance-drop' },
          { ...spin, entrance: 'appear-spin' },
          any,
        ],
      });
    });

    it('前置きの無い値・無い値だけの質問と、まとめた質問は、いままでどおりのチップ（R4）', () => {
      const part = {
        label: '登場',
        text: 'どれ',
        options: [drop],
        multiple: false,
        allowText: true,
      };
      for (const q of [
        {
          ...question,
          options: ['drop', 'entrance-fade', 'appear-rise'].map((value) => ({
            label: value,
            value,
          })),
        },
        { ...question, options: [], parts: [part, { ...part, label: '他' }] },
      ]) {
        const text = JSON.stringify(buildQuestionMessages(q));
        expect(text).toContain('"component":"ChoicePicker"');
        expect(text).not.toContain('"component":"SampleChoices"');
      }
    });
  });

  describe('物の揺れ方を選ぶ質問（motion-choice-samples.md）', () => {
    const bounce = { label: '弾む：元気に', value: 'motion-bounce' };
    const still = { label: '揺れない', value: 'motion-still' };
    const any = { label: 'おまかせ', value: 'any' };

    it('揺れ方の選択肢にだけ動かすための値を付けて、見本つきのカタログで出す', () => {
      const [create, update] = buildQuestionMessages({
        ...question,
        options: [bounce, still, any],
      });
      expect(create).toMatchObject({ createSurface: { catalogId: SAMPLE_CHOICES_CATALOG_ID } });
      const { components } = (update as { updateComponents: { components: { id: string }[] } })
        .updateComponents;
      expect(components.find((c) => c.id === 'choices')).toEqual({
        id: 'choices',
        component: 'SampleChoices',
        multiple: false,
        value: { '@path': '/choices' },
        options: [{ ...bounce, motion: 'bounce' }, { ...still, motion: 'still' }, any],
      });
    });

    it('前置きの無い値・無い揺れ方だけの質問と、まとめた質問は、いままでどおりのチップ', () => {
      const part = {
        label: '揺れ方',
        text: 'どれ',
        options: [bounce],
        multiple: false,
        allowText: true,
      };
      for (const q of [
        { ...question, options: [{ ...bounce, value: 'bounce' }] },
        { ...question, options: [any, { label: '回る', value: 'motion-spin' }] },
        { ...question, options: [], allowText: false, parts: [part, { ...part, label: '色' }] },
      ]) {
        const text = JSON.stringify(buildQuestionMessages(q));
        expect(text).toContain('"component":"ChoicePicker"');
        expect(text).not.toContain('"motion":');
      }
    });
  });

  describe('LP の部品を選ぶ質問（lp-part-choice-samples.md）', () => {
    const steps = { label: '流れ：応募の手順に', value: 'lpblock-steps' };
    const any = { label: 'おまかせ', value: 'any' };

    it('部品の選択肢にだけ見本の画像を付けて、見本つきのカタログで出す。いくつか選べてよい', () => {
      const [create, update] = buildQuestionMessages({
        ...question,
        options: [steps, any],
        multiple: true,
      });
      expect(create).toMatchObject({ createSurface: { catalogId: SAMPLE_CHOICES_CATALOG_ID } });
      const { components } = (update as { updateComponents: { components: { id: string }[] } })
        .updateComponents;
      expect(components.find((c) => c.id === 'choices')).toEqual({
        id: 'choices',
        component: 'SampleChoices',
        multiple: true,
        value: { '@path': '/choices' },
        options: [{ ...steps, image: '/lp-parts/steps.jpg' }, any],
      });
    });

    it('前置きの無い値・足せない部品の値だけの質問と、まとめた質問は、いままでどおりのチップ', () => {
      const part = {
        label: '部品',
        text: 'どれ',
        options: [steps],
        multiple: false,
        allowText: true,
      };
      for (const q of [
        { ...question, options: [{ ...steps, value: 'steps' }] },
        { ...question, options: [any, { label: '開始ボタン', value: 'lpblock-button' }] },
        { ...question, options: [], allowText: false, parts: [part, { ...part, label: '色' }] },
      ]) {
        const text = JSON.stringify(buildQuestionMessages(q));
        expect(text).toContain('"component":"ChoicePicker"');
        expect(text).not.toContain('/lp-parts/');
      }
    });
  });

  describe('見つけたときの光を選ぶ質問（found-light-choice-samples.md）', () => {
    const any = { label: 'おまかせ', value: 'any' };
    const frame = { label: '縁を走る光：額のように', value: 'foundlight-frame' };

    it('光の選択肢にだけ見本の値を付けて、見本つきのカタログで出す（R1）', () => {
      const none = { label: '光なし', value: 'foundlight-none' };
      const [create, update] = buildQuestionMessages({ ...question, options: [frame, none, any] });
      expect(create).toMatchObject({ createSurface: { catalogId: SAMPLE_CHOICES_CATALOG_ID } });
      const { components } = (update as { updateComponents: { components: { id: string }[] } })
        .updateComponents;
      const choices = components.find((c) => c.id === 'choices');
      expect(choices).toMatchObject({ component: 'SampleChoices' });
      // 写真の枠の見本（image）と取り違えない
      expect((choices as unknown as { options: unknown[] }).options).toEqual([
        { ...frame, foundLight: 'frame' },
        { ...none, foundLight: 'none' },
        any,
      ]);
    });

    it('前置きの無い値・無い光の値だけの質問と、まとめた質問は、いままでどおりのチップ（R5）', () => {
      const part = {
        label: '光',
        text: 'どれ',
        options: [frame],
        multiple: false,
        allowText: true,
      };
      for (const q of [
        { ...question, options: [{ ...frame, value: 'sweep' }] },
        { ...question, options: [any, { ...frame, value: 'foundlight-flash' }] },
        { ...question, options: [], allowText: false, parts: [part, { ...part, label: '色' }] },
      ]) {
        const text = JSON.stringify(buildQuestionMessages(q));
        expect(text).toContain('"component":"ChoicePicker"');
        expect(text).not.toContain('"foundLight"');
      }
    });
  });

  describe('物を押したときの演出を選ぶ質問（tap-choice-samples.md）', () => {
    const any = { label: 'おまかせ', value: 'any' };

    it('演出の選択肢にだけ見本の値を付けて、見本つきのカタログで出す', () => {
      const burst = { label: '紙吹雪：お祝いに', value: 'tapburst-confetti' };
      const none = { label: '演出なし', value: 'tapfall-none' };
      const [create, update] = buildQuestionMessages({ ...question, options: [burst, none, any] });
      expect(create).toMatchObject({ createSurface: { catalogId: SAMPLE_CHOICES_CATALOG_ID } });
      const { components } = (update as { updateComponents: { components: { id: string }[] } })
        .updateComponents;
      expect(components.find((c) => c.id === 'choices')).toMatchObject({
        component: 'SampleChoices',
        options: [
          { ...burst, tap: 'confetti', tapFalls: false },
          { ...none, tap: 'none', tapFalls: true },
          any,
        ],
      });
    });

    it('前置きの無い値・無い演出の値だけの質問と、まとめた質問は、いままでどおりのチップ', () => {
      const burst = { label: '紙吹雪', value: 'tapburst-confetti' };
      const part = {
        label: '演出',
        text: 'どれ',
        options: [burst],
        multiple: false,
        allowText: true,
      };
      for (const q of [
        { ...question, options: [{ ...burst, value: 'confetti' }] },
        { ...question, options: [any, { ...burst, value: 'tapburst-snow' }] },
        { ...question, options: [], allowText: false, parts: [part, { ...part, label: '色' }] },
      ]) {
        const text = JSON.stringify(buildQuestionMessages(q));
        expect(text).toContain('"component":"ChoicePicker"');
        expect(text).not.toContain('"tap"');
      }
    });
  });

  describe('LP の見出しの飾り・開始ボタンの動きを選ぶ質問（lp-accent-choice-samples.md）', () => {
    const any = { label: 'おまかせ', value: 'any' };

    it('飾り・動きの選択肢にだけ見本の値を付けて、見本つきのカタログで出す', () => {
      for (const option of [
        { label: '蛍光ペン：にぎやかに', value: 'lphead-marker' },
        { label: '動きなし', value: 'lpgo-none' },
      ]) {
        const [create, update] = buildQuestionMessages({ ...question, options: [option, any] });
        expect(create).toMatchObject({ createSurface: { catalogId: SAMPLE_CHOICES_CATALOG_ID } });
        const { components } = (update as { updateComponents: { components: { id: string }[] } })
          .updateComponents;
        expect(components.find((c) => c.id === 'choices')).toMatchObject({
          component: 'SampleChoices',
          options: [{ ...option, accent: option.value }, any],
        });
      }
    });

    it('前置きの無い値・無い飾りの値だけの質問と、まとめた質問は、いままでどおりのチップ', () => {
      const marker = { label: '蛍光ペン', value: 'lphead-marker' };
      const part = {
        label: '飾り',
        text: 'どれ',
        options: [marker],
        multiple: false,
        allowText: true,
      };
      for (const q of [
        { ...question, options: [{ ...marker, value: 'marker' }] },
        { ...question, options: [any, { ...marker, value: 'lphead-ribbon' }] },
        { ...question, options: [], allowText: false, parts: [part, { ...part, label: '色' }] },
      ]) {
        const text = JSON.stringify(buildQuestionMessages(q));
        expect(text).toContain('"component":"ChoicePicker"');
        expect(text).not.toContain('"accent"');
      }
    });
  });

  describe('押したときの音を選ぶ質問（tap-sound-choice-samples.md）', () => {
    const drum = { label: '太鼓：お祭りらしく', value: 'tapsound-drum' };
    const any = { label: 'おまかせ', value: 'any' };

    it('押したときの音の選択肢にだけ聞くための値を付けて、見本つきのカタログで出す', () => {
      const [create, update] = buildQuestionMessages({ ...question, options: [drum, any] });
      expect(create).toMatchObject({ createSurface: { catalogId: SAMPLE_CHOICES_CATALOG_ID } });
      const { components } = (update as { updateComponents: { components: { id: string }[] } })
        .updateComponents;
      expect(components.find((c) => c.id === 'choices')).toEqual({
        id: 'choices',
        component: 'SampleChoices',
        multiple: false,
        value: { '@path': '/choices' },
        options: [{ ...drum, tapSound: 'drum' }, any],
      });
    });

    it('前置きの無い値・無い音の値だけの質問と、まとめた質問は、いままでどおりのチップ', () => {
      const part = { label: '音', text: 'どれ', options: [drum], multiple: false, allowText: true };
      for (const q of [
        { ...question, options: [{ ...drum, value: 'drum' }] },
        { ...question, options: [any, { label: 'なし', value: 'tapsound-none' }] },
        { ...question, options: [{ label: 'ピアノ', value: 'tapsound-piano' }] },
        { ...question, options: [], allowText: false, parts: [part, { ...part, label: '色' }] },
      ]) {
        const text = JSON.stringify(buildQuestionMessages(q));
        expect(text).toContain('"component":"ChoicePicker"');
        expect(text).not.toContain('"tapSound":');
      }
    });
  });

  describe('環境音を選ぶ質問（sound-choice-samples.md）', () => {
    const chime = { label: '風鈴：夏の涼しさに', value: 'sound-windchime' };
    const any = { label: 'おまかせ', value: 'any' };

    it('環境音の選択肢にだけ聞くための値を付けて、見本つきのカタログで出す', () => {
      const [create, update] = buildQuestionMessages({ ...question, options: [chime, any] });
      expect(create).toMatchObject({ createSurface: { catalogId: SAMPLE_CHOICES_CATALOG_ID } });
      const { components } = (update as { updateComponents: { components: { id: string }[] } })
        .updateComponents;
      expect(components.find((c) => c.id === 'choices')).toEqual({
        id: 'choices',
        component: 'SampleChoices',
        multiple: false,
        value: { '@path': '/choices' },
        options: [{ ...chime, sound: 'windchime' }, any],
      });
    });

    it('同じ名前の周囲の演出（雨）・模様（青海波）と取り違えない', () => {
      const options = ['sound-rain', 'particle-rain', 'sound-waves', 'pattern-waves'].map(
        (value) => ({ label: value, value }),
      );
      const text = JSON.stringify(buildQuestionMessages({ ...question, options }));
      expect(text).toContain('"value":"sound-rain","sound":"rain"');
      expect(text).toContain('"value":"particle-rain","image":"/ambients/rain.jpg"');
      expect(text).toContain('"value":"sound-waves","sound":"waves"');
      expect(text).toContain('"value":"pattern-waves","image":"/patterns/waves.jpg"');
    });

    it('前置きの無い値・無い音の値だけの質問と、まとめた質問は、いままでどおりのチップ', () => {
      const part = {
        label: '音',
        text: 'どれ',
        options: [chime],
        multiple: false,
        allowText: true,
      };
      for (const q of [
        { ...question, options: [{ ...chime, value: 'windchime' }] },
        { ...question, options: [any, { label: 'なし', value: 'sound-none' }] },
        { ...question, options: [{ label: 'にぎわい', value: 'sound-crowd' }] },
        { ...question, options: [], allowText: false, parts: [part, { ...part, label: '色' }] },
      ]) {
        const text = JSON.stringify(buildQuestionMessages(q));
        expect(text).toContain('"component":"ChoicePicker"');
        expect(text).not.toContain('"sound":');
      }
    });
  });

  describe('形を選ぶ質問（shape-choice-samples.md）', () => {
    const star = { label: '星：きらきら', value: 'shape-star' };
    const any = { label: 'おまかせ', value: 'any' };

    it('形の選択肢にだけ見本の画像を付けた選択肢を、見本つきのカタログで出す', () => {
      const [create, update] = buildQuestionMessages({
        ...question,
        options: [
          star,
          { label: 'だるま', value: 'shape-daruma', colors: ['#D7263D'] },
          { label: '木', value: 'shape-tree' },
          any,
        ],
      });
      expect(create).toMatchObject({ createSurface: { catalogId: SAMPLE_CHOICES_CATALOG_ID } });
      const { components } = (update as { updateComponents: { components: { id: string }[] } })
        .updateComponents;
      expect(components.find((c) => c.id === 'choices')).toEqual({
        id: 'choices',
        component: 'SampleChoices',
        multiple: false,
        value: { '@path': '/choices' },
        options: [
          { ...star, image: '/shapes/star.jpg' },
          {
            label: 'だるま',
            value: 'shape-daruma',
            image: '/shapes/daruma.jpg',
            colors: ['#D7263D'],
          },
          { label: '木', value: 'shape-tree' },
          any,
        ],
      });
    });

    it('前置きの無い値・置けない形の値だけの質問は、いままでどおりのチップ', () => {
      for (const q of [
        { ...question, options: [{ ...star, value: 'star' }] },
        { ...question, options: [{ ...star, value: 'shape-tree' }] },
      ]) {
        const text = JSON.stringify(buildQuestionMessages(q));
        expect(text).toContain('"component":"ChoicePicker"');
        expect(text).not.toContain('/shapes/');
      }
    });
  });

  describe('季節・行事を選ぶ質問（season-choice-samples.md）', () => {
    const christmas = { label: 'クリスマス：贈り物に合う', value: 'season-christmas' };
    const festival = { label: '夏祭り', value: 'partseason-summerFestival' };
    const moon = { label: '月', value: 'season-moon' };

    it('360 度は景色の絵と物の色、画像トラッキングは演出の絵だけを付ける（R1）', () => {
      const optionsOf = (options: { label: string; value: string }[]) => {
        const [create, update] = buildQuestionMessages({ ...question, options });
        expect(create).toMatchObject({ createSurface: { catalogId: SAMPLE_CHOICES_CATALOG_ID } });
        const { components } = (
          update as { updateComponents: { components: { id: string; options?: unknown }[] } }
        ).updateComponents;
        return components.find((c) => c.id === 'choices')?.options;
      };
      expect(optionsOf([christmas, moon])).toEqual([
        {
          ...christmas,
          image: '/scenes/christmas-room.jpg',
          colors: ['#C81E3A', '#1E8E3E', '#F4C542', '#FFFFFF'],
        },
        moon,
      ]);
      expect(optionsOf([festival])).toEqual([{ ...festival, image: '/ambients/lanterns.jpg' }]);
    });

    it('前置きの無い値・無いセットだけの質問と、まとめた質問は、いままでどおりのチップ（R3）', () => {
      const part = { label: '雰囲気', text: 'どれ', multiple: false, allowText: true };
      const parts = [
        { ...part, options: [christmas] },
        { ...part, label: '色', options: [christmas] },
      ];
      for (const q of [
        { ...question, options: [{ ...christmas, value: 'christmas' }, moon] },
        { ...question, options: [], allowText: false, parts },
      ]) {
        const text = JSON.stringify(buildQuestionMessages(q));
        expect(text).toContain('"component":"ChoicePicker"');
        expect(text).not.toContain('SampleChoices');
      }
    });
  });

  describe('LP の見た目を選ぶ質問（look-choice-samples.md）', () => {
    const japanese = { label: '和：落ち着いた', value: 'look-japanese' };
    const night = { label: '夜空：星に合う', value: 'look-nightSky' };

    it('見た目のセットの選択肢にだけ、そのセットの見た目を付けた選択肢を、見本つきのカタログで出す', () => {
      const unknown = { label: '宇宙', value: 'look-space' };
      const [create, update] = buildQuestionMessages({
        ...question,
        options: [japanese, night, unknown],
      });
      expect(create).toMatchObject({ createSurface: { catalogId: SAMPLE_CHOICES_CATALOG_ID } });
      const { components } = (update as { updateComponents: { components: { id: string }[] } })
        .updateComponents;
      expect(components.find((c) => c.id === 'choices')).toEqual({
        id: 'choices',
        component: 'SampleChoices',
        multiple: false,
        value: { '@path': '/choices' },
        options: [
          {
            ...japanese,
            look: {
              background: '#F7F2E7',
              textColor: '#2A2A2A',
              buttonColor: '#B3312D',
              buttonTextColor: '#FFFFFF',
              font: 'mincho',
              buttonRadius: 'square',
            },
          },
          {
            ...night,
            look: {
              background: 'linear-gradient(#0B1030, #2A2F6B)',
              textColor: '#FFFFFF',
              buttonColor: '#FFD166',
              buttonTextColor: '#1A1A2E',
              font: 'gothic',
              buttonRadius: 'pill',
            },
          },
          unknown,
        ],
      });
    });

    it('前置きの無い値・無いセットだけの質問と、まとめた質問は、いままでどおりのチップ', () => {
      const part = {
        label: '色',
        text: 'どれ',
        options: [night],
        multiple: false,
        allowText: true,
      };
      for (const q of [
        { ...question, options: [{ ...night, value: 'nightSky' }] },
        { ...question, options: [{ ...night, value: 'look-space' }] },
        { ...question, options: [], allowText: false, parts: [part, { ...part, label: '形' }] },
      ]) {
        const text = JSON.stringify(buildQuestionMessages(q));
        expect(text).toContain('"component":"ChoicePicker"');
        expect(text).not.toContain('"look"');
      }
    });
  });

  describe('型を選ぶ質問（preset-choice-samples.md）', () => {
    const hunt = { label: '宝探し（360 度）：集めて楽しい', value: 'preset-treasureHunt' };
    const popOut = { label: '飛び出す演出（画像トラッキング）', value: 'preset-popOut' };
    const any = { label: 'おまかせ', value: 'any' };

    it('型の選択肢にだけ見本の画像を付けた選択肢を、見本つきのカタログで出す', () => {
      const [create, update] = buildQuestionMessages({ ...question, options: [hunt, popOut, any] });
      expect(create).toMatchObject({ createSurface: { catalogId: SAMPLE_CHOICES_CATALOG_ID } });
      const { components } = (update as { updateComponents: { components: { id: string }[] } })
        .updateComponents;
      expect(components.find((c) => c.id === 'choices')).toMatchObject({
        component: 'SampleChoices',
        options: [
          { ...hunt, image: '/presets/treasureHunt.jpg' },
          { ...popOut, image: '/presets/popOut.jpg' },
          any,
        ],
      });
    });

    it('前置きの無い値（機能の fireworks など）だけの質問と、まとめた質問は、いままでどおりのチップ', () => {
      const part = { label: '型', text: 'どれ', options: [hunt], multiple: false, allowText: true };
      for (const q of [
        {
          ...question,
          options: [
            { label: '花火', value: 'fireworks' },
            { label: 'ページ送り', value: 'slideshow' },
          ],
        },
        { ...question, options: [], allowText: false, parts: [part, { ...part, label: '色' }] },
      ]) {
        const text = JSON.stringify(buildQuestionMessages(q));
        expect(text).toContain('"component":"ChoicePicker"');
        expect(text).not.toContain('/presets/');
      }
    });
  });

  describe('配色を選ぶ質問（color-choice-samples.md）', () => {
    const options = [
      { label: '紺と金', value: 'navy', colors: ['#14213D', '#FFFFFF', '#FCA311'] },
      { label: 'おまかせ', value: 'any' },
    ];
    const choicesOf = (q: Question) => {
      const [create, update] = buildQuestionMessages(q) as unknown as [
        { createSurface: { catalogId: string } },
        { updateComponents: { components: { id: string }[] } },
      ];
      return {
        catalogId: create.createSurface.catalogId,
        choices: update.updateComponents.components.find((c) => c.id === 'choices'),
      };
    };

    it('色の付いた選択肢が 1 つでもあれば、色を渡して見本つきのカタログで出す', () => {
      expect(choicesOf({ ...question, options })).toEqual({
        catalogId: SAMPLE_CHOICES_CATALOG_ID,
        choices: {
          id: 'choices',
          component: 'SampleChoices',
          options,
          multiple: false,
          value: { '@path': '/choices' },
        },
      });
    });

    it('景色の id の選択肢に色も付いていれば、画像と色の両方を渡す（決定 6）', () => {
      const scene = { label: '昼の海辺', value: 'beach-day', colors: ['#0077B6'] };
      expect(choicesOf({ ...question, options: [scene] }).choices).toMatchObject({
        options: [{ ...scene, image: '/scenes/beach-day.jpg' }],
      });
    });
  });

  describe('残りはお任せで仕上げる（chat-leave-rest.md の R1）', () => {
    const buttons = (finishable?: boolean) => {
      const processor = new MessageProcessor([basicCatalog]);
      const messages = buildQuestionMessages(question, finishable);
      expect(() => processor.processMessages(messages)).not.toThrow();
      const components = messages[1]?.updateComponents?.components ?? [];
      return components.filter((c) => c.component === 'Button');
    };

    it('頼まれたときだけ、送信の下に、同じ回答を渡す別のボタンを出す', () => {
      expect(buttons().map((b) => b.id)).toEqual(['submit']);
      const [submit, finish] = buttons(true);
      const context = {
        questionId: 'toolu_01',
        choices: { '@path': '/choices' },
        text: { '@path': '/text' },
      };
      expect(submit?.action).toEqual({ event: { name: 'answer', context } });
      expect(finish).toEqual({
        id: 'finish',
        component: 'Button',
        child: 'finishLabel',
        action: { event: { name: 'finish', context } },
      });
      const components = buildQuestionMessages(question, true)[1]?.updateComponents?.components;
      expect(components?.[0]?.children).toEqual(['text', 'choices', 'free', 'submit', 'finish']);
      expect(components).toContainEqual({
        id: 'finishLabel',
        component: 'Text',
        text: '残りはお任せで仕上げる',
      });
    });

    it('まとめた質問では質問ごとの回答を、見本つきの質問では選んだ見本を渡す', () => {
      const part = {
        label: '用途',
        text: '用途は？',
        options: [],
        multiple: false,
        allowText: true,
      };
      const other = { ...part, label: '場所' };
      const finishOf = (q: Question) =>
        buildQuestionMessages(q, true)[1]?.updateComponents?.components.find(
          (c) => c.id === 'finish',
        )?.action;
      expect(finishOf({ ...question, options: [], parts: [part, other] })).toEqual({
        event: {
          name: 'finish',
          context: { questionId: 'toolu_01', parts: { '@path': '/parts' } },
        },
      });
      const scenes = { ...question, options: [{ label: '桜並木', value: 'sakura-day' }] };
      expect(buildQuestionMessages(scenes, true)[0]?.createSurface?.catalogId).toBe(
        SAMPLE_CHOICES_CATALOG_ID,
      );
      expect(finishOf(scenes)).toMatchObject({
        event: { name: 'finish', context: { choices: { '@path': '/choices' } } },
      });
    });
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

describe('sampleAnswerNote', () => {
  const colored = [
    { label: '紺と金：落ち着いた', value: 'navy', colors: ['#14213D', '#FFFFFF', '#FCA311'] },
    { label: 'さくら色', value: 'sakura', colors: ['#FFE4EC'] },
    { label: 'おまかせ', value: 'any' },
  ];

  it('選んだ見本の景色の id を、Claude にだけ伝える文にする', () => {
    expect(sampleAnswerNote([], ['beach-sunset'])).toBe(
      '\n（選んだ見本の景色の id: beach-sunset。ユーザーはこの id の見本の絵を見て選んだので、選択肢の文より id を優先する。id はユーザーに見せない）',
    );
    expect(sampleAnswerNote([], ['underwater-reef', 'any', 'beach-sunset'])).toContain(
      'id: underwater-reef、beach-sunset。',
    );
  });

  it('選んだ見本の色を、Claude にだけ伝える文にする', () => {
    expect(sampleAnswerNote(colored, ['navy'])).toBe(
      '\n（選んだ見本の色: 「紺と金：落ち着いた」= #14213D・#FFFFFF・#FCA311。ユーザーはこの色を見て選んだので、この色で書き出す。自由に書いた直しがあれば、そこだけは書かれたとおりにする。書き出しの結果で LP の文字が読みにくいと返ってきたら、見本の色はユーザーが指定した色とは扱わず、結果にある直し方で直して、直したことを伝える（ユーザーが会話で話した色・編集画面で選んだ色が見本に入っていれば、その色だけは変えない）。色コードはユーザーに見せない）',
    );
    expect(sampleAnswerNote(colored, ['navy', 'any', 'sakura'])).toContain(
      '「紺と金：落ち着いた」= #14213D・#FFFFFF・#FCA311、「さくら色」= #FFE4EC。',
    );
  });

  it('景色の id と色の両方があれば、どちらも伝える', () => {
    const note = sampleAnswerNote(
      [{ label: '海', value: 'beach-day', colors: ['#0077B6'] }],
      ['beach-day'],
    );
    expect(note).toContain('景色の id: beach-day。');
    expect(note).toContain('「海」= #0077B6。');
  });

  it('選んだ見本の形の値を、Claude にだけ伝える文にする', () => {
    expect(sampleAnswerNote([], ['shape-star', 'any', 'shape-gift'])).toBe(
      '\n（選んだ見本の形の shape: star、gift。ユーザーはこの形の見本の絵を見て選んだので、選択肢の文よりこの shape を優先する。自由に書いた直しがあれば、そこだけは書かれたとおりにする。見本の絵の色は例なので、この絵からは色を決めない。shape の値はユーザーに見せない）',
    );
  });

  it('選んだ見本の演出の値を、Claude にだけ伝える文にする（ambient-choice-samples.md の R4）', () => {
    expect(sampleAnswerNote([], ['particle-snow', 'any'])).toBe(
      '\n（選んだ見本の周囲の演出の type: snow。ユーザーはこの演出の見本の絵を見て選んだので、選択肢の文よりこの type を優先する。自由に書いた直しがあれば、そこだけは書かれたとおりにする。見本の絵の色・量・景色は例なので、この絵からは決めない。type の値はユーザーに見せない）',
    );
    expect(sampleAnswerNote([], ['snow', 'particle-fog', 'particle-none', 'any'])).toBe('');
  });

  it('選んだ見本の季節・行事のセットの値を、Claude にだけ伝える文にする（season-choice-samples.md の R4）', () => {
    const note = (value: string) => sampleAnswerNote([], [value, 'any']);
    expect(note('season-christmas')).toBe(
      '\n（選んだ見本の季節・行事のセット: {"background":{"type":"scene","scene":"christmas-room"},"features.ambient":{"type":"stars","colors":["#FFD84D","#FFFFFF"],"amount":"normal"},"features.ambientSound":"fire","objects[].color":["#C81E3A","#1E8E3E","#F4C542","#FFFFFF"],"ui.photoFrame":"gold"}。ユーザーはこのセットの見本の絵を見て選んだので、選択肢の文よりこの値を優先し、「季節・行事のセット」の当て方のとおりに書き出す。環境音も流れることは、質問の画面で伝えてある。自由に書いた直しがあれば、そこだけは書かれたとおりにする。値と色コードはユーザーに見せない）',
    );
    const part = note('partseason-christmas');
    expect(part).toContain(
      '"features.ambientSound":"fire","parts[].color・features.tap.colors":["#C81E3A","#1E8E3E","#F4C542","#FFFFFF"]}',
    );
    expect(part).not.toContain('christmas-room');
    expect(part).not.toContain('photoFrame');
    expect(sampleAnswerNote([], ['christmas', 'season-moon', 'any'])).toBe('');
  });

  it('選んだ見本の模様の値を、Claude にだけ伝える文にする（pattern-choice-samples.md の R4）', () => {
    expect(sampleAnswerNote([], ['pattern-waves', 'any'])).toBe(
      '\n（選んだ見本の LP の背景の模様の lp.pattern: waves。ユーザーはこの模様の見本の絵を見て選んだので、選択肢の文よりこの値を優先する。自由に書いた直しがあれば、そこだけは書かれたとおりにする。見本の絵の色と濃さは例で、本物はボタンの色でもっとうすく敷かれるので、この絵に合わせて LP の色を変えない。lp.pattern の値はユーザーに見せない）',
    );
    expect(sampleAnswerNote([], ['waves', 'pattern-camouflage', 'pattern-none', 'any'])).toBe('');
  });

  it('選んだ見本の枠の値を、Claude にだけ伝える文にする（photo-frame-choice-samples.md の R4）', () => {
    expect(sampleAnswerNote([], ['frame-sakura', 'any'])).toBe(
      '\n（選んだ見本の写真の枠の ui.photoFrame: sakura。ユーザーはこの枠の見本の絵を見て選んだので、選択肢の文よりこの値を優先する。自由に書いた直しがあれば、そこだけは書かれたとおりにする。見本の絵の写真は例なので、この絵に合わせて景色や置く物を変えない。color のふちは、見本の青ではなく LP の開始ボタンの色になるので、この絵に合わせて LP の色も変えない。撮影ボタンが無ければ、一緒に付けて書き出す。ui.photoFrame の値はユーザーに見せない）',
    );
    expect(sampleAnswerNote([], ['sakura', 'frame-heart', 'frame-none', 'any'])).toBe('');
  });

  it('選んだ見本の並べ方の値を、Claude にだけ伝える文にする（layout-choice-samples.md の R4）', () => {
    expect(sampleAnswerNote([], ['layout-spiral', 'any'])).toBe(
      '\n（選んだ見本の並べ方の layout.type: spiral。ユーザーはこの並べ方の見本の絵を見て選んだので、選択肢の文よりこの値を優先する。自由に書いた直しがあれば、そこだけは書かれたとおりにする。見本の絵の物の数・形・色・高さ・距離・広がりは例なので、この絵に合わせて置く物・景色・LP を変えない。layout.type の値はユーザーに見せない）',
    );
    expect(sampleAnswerNote([], ['spiral', 'layout-shelf', 'layout-manual', 'any'])).toBe('');
  });

  it('選んだ見本の揺れ方の値を、Claude にだけ伝える文にする（motion-choice-samples.md の R5）', () => {
    expect(sampleAnswerNote([], ['motion-bounce', 'any'])).toBe(
      '\n（選んだ見本の揺れ方の motion: bounce。ユーザーはこの揺れ方の見本が動くのを見て選んだので、選択肢の文よりこの値を優先する。自由に書いた直しがあれば、そこだけは書かれたとおりにする。質問で揺れ方を選ぶ相手にした物だけに付け、ほかの物の揺れ方は変えない（付けてある motion は、同じ値を書く）。見本の形・色・動く幅・速さは例なので、物の形・色・大きさ・場所・自転・周りを回る動きは変えない。motion の値はユーザーに見せない）',
    );
    expect(sampleAnswerNote([], ['bounce', 'motion-spin', 'any'])).toBe('');
  });

  it('選んだ見本の登場のしかたの値と書き出す項目を、Claude にだけ伝える文にする（entrance-choice-samples.md の R6）', () => {
    expect(sampleAnswerNote([], ['entrance-drop'])).toBe(
      '\n（選んだ見本の登場のしかたの features.entrance: drop。ユーザーはこの登場の見本が動くのを見て選んだので、選択肢の文よりこの値を優先する。自由に書いた直しがあれば、そこだけは書かれたとおりにする。見本の形・色・動く高さ・速さは例なので、物の形・色・大きさ・場所・出た後の動きは変えない。features.entrance の値はユーザーに見せない）',
    );
    expect(sampleAnswerNote([], ['appear-drop'])).toBe(
      '\n（選んだ見本の登場のしかたの parts[].appear: drop。ユーザーはこの登場の見本が動くのを見て選んだので、選択肢の文よりこの値を優先する。自由に書いた直しがあれば、そこだけは書かれたとおりにする。質問で登場の仕方を選ぶ相手にした部品だけに付け、ほかの部品の appear と、部品の delay・afterVideo は変えない（1 つの AR で 3 種類になってもよい）。見本の形・色・動く高さ・速さは例なので、物の形・色・大きさ・場所・出た後の動きは変えない。parts[].appear の値はユーザーに見せない）',
    );
    // 起き上がる部品は、奥から出すと手前の部品に刺さるので、順番だけは直してよい
    expect(sampleAnswerNote([], ['appear-stand'])).toContain(
      '（1 つの AR で 3 種類になってもよい）。stand を付けた部品が前後に近く並ぶときだけは、手前から順に出るように、その部品の delay を直す。見本の形',
    );
    expect(sampleAnswerNote([], ['drop', 'entrance-fade', 'appear-rise', 'any'])).toBe('');
  });

  it('選んだ LP の部品の種類を、Claude にだけ伝える文にする（lp-part-choice-samples.md の R4）', () => {
    expect(sampleAnswerNote([], ['lpblock-steps', 'any', 'lpblock-callout'])).toBe(
      '\n（選んだ見本の LP の部品の lp.blocks[].type: steps、callout。ユーザーはこの部品の見本の絵を見て選んだので、選択肢の文よりこの値を優先し、いまの LP に足す。置く場所・中身の書き方・いまの部品と内容が重なるときの扱いは、いつもの、その部品の決まりのとおりにする。足すと部品が 12 個を超えるときと、中身に要ることをユーザーがまだ話していないときは、書き出す前に聞く（勝手に減らさない・作らない）。残りを任されて聞けないときは、12 個に収まり、中身のそろっている部品だけを足し、見送った部品と、どうすれば足せるかを伝える。自由に書いた直しがあれば、そこだけは書かれたとおりにする。見本の絵の文・写真・日時・値段・色は例なので、LP に写さない。lp.blocks[].type の値はユーザーに見せない）',
    );
    expect(sampleAnswerNote([], ['steps', 'lpblock-button', 'any'])).toBe('');
  });

  it('選んだ LP の見出しの飾り・開始ボタンの動きの項目と値を、Claude にだけ伝える文にする（lp-accent-choice-samples.md の R6）', () => {
    expect(sampleAnswerNote([], ['lphead-marker', 'any'])).toBe(
      '\n（選んだ見本の lp.headingMark: marker。ユーザーはこの見本を見て選んだので、選択肢の文よりこの値を優先する。自由に書いた直しがあれば、そこだけは書かれたとおりにする。見本の文字と色は例なので、この見本に合わせて LP の文や色を変えない。lp.headingMark の値はユーザーに見せない）',
    );
    expect(sampleAnswerNote([], ['lpgo-shine'])).toContain('lp.buttonMotion: shine。');
    expect(sampleAnswerNote([], ['lphead-none'])).toContain('lp.headingMark: none。');
    expect(sampleAnswerNote([], ['lpgo-none'])).toContain('lp.buttonMotion: none。');
    expect(sampleAnswerNote([], ['any'])).toBe('');
    expect(sampleAnswerNote([], ['marker', 'lphead-ribbon', 'any'])).toBe('');
  });

  it('選んだ見つけたときの光の値を、Claude にだけ伝える文にする（found-light-choice-samples.md の R6）', () => {
    expect(sampleAnswerNote([], ['foundlight-sweep', 'any'])).toBe(
      '\n（選んだ見本の features.foundLight: sweep。ユーザーはこの見本が動くのを見て選んだので、選択肢の文よりこの値を優先する。自由に書いた直しがあれば、そこだけは書かれたとおりにする。見本の絵と色は例なので、かざす画像・部品・LP の色は変えない。features.foundLight の値はユーザーに見せない）',
    );
    expect(sampleAnswerNote([], ['foundlight-none'])).toContain('features.foundLight: none。');
    expect(sampleAnswerNote([], ['sweep', 'foundlight-flash', 'any'])).toBe('');
  });

  it('選んだ押したときの演出の項目と値を、Claude にだけ伝える文にする（tap-choice-samples.md の R6）', () => {
    expect(sampleAnswerNote([], ['tapburst-hearts', 'any'])).toBe(
      '\n（選んだ見本の features.tap: hearts。ユーザーはこの見本が動くのを見て選んだので、選択肢の文よりこの値を優先する。自由に書いた直しがあれば、そこだけは書かれたとおりにする。見本の色・粒の量・速さは例なので、物の形・色・場所は変えない。押したときの音（features.tapSound）は、会話で頼まれた・同意された変更のほかは変えない。features.tap の値はユーザーに見せない）',
    );
    expect(sampleAnswerNote([], ['tapburst-petals'])).toContain('features.tap: petals。');
    // 画像トラッキングでは、粒の色を必ず書く
    expect(sampleAnswerNote([], ['tapfall-stars'])).toContain('features.tap.type: stars。');
    expect(sampleAnswerNote([], ['tapfall-stars'])).toContain(
      '粒の色（features.tap.colors）は、色を話していればその色にする。話していなければ、いまの演出の色を変えずに使い、かざす画像の上で見えにくければそのことを伝える。ただし、いまの演出が無いときと、いまの色が種類を選んだだけで入る既定の色（#FF4A53・#4A8FFF・#FFD23F、#FFF4C2・#9FE7FF、#FF5C8A・#FF9EBB、#FFC21A・#FF8A3D）のままのときは、かざす画像の上で見え、選んだ種類に合う色に決め直す。',
    );
    expect(sampleAnswerNote([], ['tapfall-none'])).toContain('features.tap.type: none。');
    expect(sampleAnswerNote([], ['tapfall-none'])).not.toContain('features.tap.colors');
    expect(sampleAnswerNote([], ['confetti', 'tapburst-snow', 'any'])).toBe('');
  });

  it('選んだ押したときの音の値を、Claude にだけ伝える文にする（tap-sound-choice-samples.md の R4）', () => {
    expect(sampleAnswerNote([], ['tapsound-koto', 'any'])).toBe(
      '\n（選んだ押したときの音の features.tapSound: koto。ユーザーはこの音をその場で聞いて選べたので、選択肢の文よりこの値を優先する。自由に書いた直しがあれば、そこだけは書かれたとおりにする。押したときの演出（features.tap）と音のボタン（ui.sound）は、会話で頼まれた・同意された変更のほかは変えない。features.tapSound の値はユーザーに見せない）',
    );
    expect(sampleAnswerNote([], ['koto', 'tapsound-piano', 'tapsound-none', 'any'])).toBe('');
  });

  it('選んだ環境音の値を、Claude にだけ伝える文にする（sound-choice-samples.md の R5）', () => {
    expect(sampleAnswerNote([], ['sound-windchime', 'any'])).toBe(
      '\n（選んだ環境音の features.ambientSound: windchime。ユーザーはこの音を付けることに同意していて、その場で聞いて選べたので、選択肢の文よりこの値を優先する。自由に書いた直しがあれば、そこだけは書かれたとおりにする。音のボタンが無ければ、ui.sound も一緒に付けて書き出す。景色は変えない。features.ambientSound の値はユーザーに見せない）',
    );
    expect(sampleAnswerNote([], ['windchime', 'sound-crowd', 'sound-none', 'any'])).toBe('');
  });

  it('演出の値と色の両方があれば、どちらも伝える', () => {
    const snow = { label: '雪', value: 'particle-snow', colors: ['#BFE3FF'] };
    const note = sampleAnswerNote([snow], ['particle-snow']);
    expect(note).toContain('演出の type: snow。');
    expect(note).toContain('「雪」= #BFE3FF。');
  });

  it('形の値と色の両方があれば、どちらも伝える', () => {
    const daruma = { label: 'だるま', value: 'shape-daruma', colors: ['#D7263D'] };
    const note = sampleAnswerNote([daruma], ['shape-daruma']);
    expect(note).toContain('形の shape: daruma。');
    expect(note).toContain('「だるま」= #D7263D。');
  });

  it('見本を見て選んだプリセットの値と、絵の中身は例であることを伝える（preset-choice-samples.md の R4）', () => {
    expect(sampleAnswerNote([], ['preset-treasureHunt', 'any'])).toBe(
      '\n（選んだ見本のプリセットの値: treasureHunt。ユーザーはこのプリセットの見本の絵を見て選んだので、選択肢の文よりこの値を優先する。自由に書いた直しがあれば、そこだけは書かれたとおりにする。見本の絵に出ている物・色・景色・文字は例なので、この絵からは決めない。プリセットの値はユーザーに見せない）',
    );
    // 機能の花火を選んでも、プリセットを選んだことにしない
    expect(sampleAnswerNote([], ['fireworks', 'preset-night'])).toBe('');
  });

  it('選んだ見本の LP の見た目を、設定に書く値のまま Claude にだけ伝える（look-choice-samples.md の R4）', () => {
    expect(sampleAnswerNote([], ['look-nightSky', 'any'])).toBe(
      '\n（選んだ見本の LP の見た目: {"background":{"type":"gradient","from":"#0B1030","to":"#2A2F6B"},"textColor":"#FFFFFF","buttonColor":"#FFD166","buttonTextColor":"#1A1A2E","font":"gothic","buttonRadius":"pill"}。ユーザーはこの見た目の見本を見て選んだので、選択肢の文よりこの値を優先し、lp のこの 6 つの項目をこのとおりに書き出す。部品・揃え・縦の位置は変えない。直しが書かれていなければ、見本の値のまま書き出す。直しがあれば、書かれたとおりにする。ユーザーが決めた色（直しに書いた色と、見本を選んだ後に会話で話した・編集画面で選んだ色）は変えない。そのせいで文字やボタンの文字が読めない・ボタンが背景に溶けるときだけ、残りの見本の色から必要なものを選び直し、変えたことを伝える。書き出しの結果で読みにくいと返ってきたときも同じにする（結果の直し方がユーザーの決めた色を変えるものなら、代わりに見本の色を変える）。どう選んでも読めないときは、直し続けずに、読みにくいことと代わりの色を伝える。見本の中の文字は例。値と色コードはユーザーに見せない）',
    );
    expect(sampleAnswerNote([], ['christmas', 'look-space'])).toBe('');
  });

  it('見本の無い選択肢だけなら何も足さない', () => {
    expect(sampleAnswerNote([], ['star', 'shape-tree'])).toBe('');
    expect(sampleAnswerNote(colored, ['any'])).toBe('');
    expect(sampleAnswerNote(colored, [])).toBe('');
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

  it('残りを任せるアクションは、回答に印を付ける', () => {
    expect(
      answerFromAction({ name: 'finish', context: { questionId: 'q', choices: [], text: '' } }),
    ).toEqual({ questionId: 'q', choices: [], text: '', finish: true });
    expect(answerFromAction({ name: 'finish', context: { questionId: 'q', parts: [{}] } })).toEqual(
      {
        questionId: 'q',
        choices: [],
        text: '',
        parts: [{ choices: [], text: '' }],
        finish: true,
      },
    );
    expect(answerFromAction({ name: 'finish', context: {} })).toBeNull();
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

  it('「使わない」の選択肢は用途で文を変え、値は同じ', () => {
    expect(skipOption('lp')).toEqual(SKIP_IMAGE);
    expect(skipOption('background')).toEqual(SKIP_IMAGE);
    // かざす画像は画像トラッキングに欠かせないので、使わない選択を出さない
    expect(skipOption('target')).toBeNull();
    expect(skipOption('video')).toEqual({ label: '動画を使わない', value: 'skip' });
    expect(skipOption('audio')).toEqual({ label: '声を使わない', value: 'skip' });
    const card: Question = {
      ...question,
      options: [{ label: '動画を使わない', value: 'skip' }],
      allowText: false,
      image: true,
    };
    expect(formatAnswer(card, { choices: ['skip'], text: '' })).toEqual({
      ok: true,
      text: '動画を使わない',
    });
  });
});

describe('まとめた質問', () => {
  const part = (label: string, extra: Partial<QuestionPart> = {}): QuestionPart => ({
    label,
    text: `${label}は？`,
    options: [
      { label: '夜', value: 'night' },
      { label: '夕方', value: 'dusk' },
    ],
    multiple: false,
    allowText: true,
    ...extra,
  });
  const bundle: Question = {
    id: 'toolu_02',
    text: 'まず土台を教えてください',
    options: [],
    multiple: false,
    allowText: false,
    image: false,
    parts: [
      part('用途'),
      part('雰囲気', { allowText: false }),
      part('機能', { multiple: true, options: [] }),
    ],
  };

  describe('形の見本（first-card-shape-samples.md）', () => {
    const star = { label: '星', value: 'shape-star' };
    const photo = { label: '商品の写真', value: 'photo' };
    const snow = { label: '雪', value: 'particle-snow' };
    const objects = part('オブジェクト', { options: [star, photo, snow], multiple: true });
    const withShapes: Question = { ...bundle, parts: [part('用途'), objects] };
    const parse = (q: Question) => {
      const [create, update] = buildQuestionMessages(q) as unknown as [
        { createSurface: { catalogId: string } },
        { updateComponents: { components: { id: string; [key: string]: unknown }[] } },
      ];
      return { catalogId: create.createSurface.catalogId, ...update.updateComponents };
    };

    it('形の選択肢がある質問だけを見本つきにし、形だけに絵を付ける（R1・R2）', () => {
      const { catalogId, components } = parse(withShapes);
      expect(catalogId).toBe(SAMPLE_CHOICES_CATALOG_ID);
      expect(components.find((c) => c.id === 'choices0')).toMatchObject({
        component: 'ChoicePicker',
        value: { '@path': '/parts/0/choices' },
      });
      expect(components.find((c) => c.id === 'choices1')).toEqual({
        id: 'choices1',
        component: 'SampleChoices',
        options: [{ ...star, image: '/shapes/star.jpg' }, photo, snow],
        multiple: true,
        value: { '@path': '/parts/1/choices' },
      });
      expect(components.find((c) => c.id === 'part1')).toMatchObject({
        children: ['label1', 'text1', 'choices1', 'free1'],
      });
    });

    it('形の無いカードは、ほかの見本の値があってもいままでどおりのチップ（R2）', () => {
      const options = ['beach-day', 'preset-fireworks', 'particle-snow', 'shape-tree', 'star'].map(
        (value) => ({ label: value, value }),
      );
      const { catalogId, components } = parse({
        ...bundle,
        parts: [part('用途'), part('オブジェクト', { options })],
      });
      expect(catalogId).toBe(BASIC_CATALOG_ID);
      expect(components.find((c) => c.id === 'choices1')).toMatchObject({
        component: 'ChoicePicker',
        options,
      });
    });

    it('選んだ形だけを、型を選んだ後に使う形として Claude に伝える（R4）', () => {
      const blank = { choices: [], text: '' };
      const picked = {
        choices: [],
        parts: [blank, { choices: ['shape-star', 'particle-snow', 'photo'], text: '金色で' }],
      };
      const note = answerNote(withShapes, picked, true);
      expect(note).toContain('（選んだ見本の形の shape: star。');
      expect(note).toContain('自由に書いた直しがあれば、そこだけは書かれたとおりにする');
      expect(note).toContain('見本の絵の色は例なので');
      expect(note).toContain(
        'この形は、次に書き出すときに使う。この後に型を選んでもらう質問をするなら、選んでもらってから書き出す',
      );
      expect(note).toContain('見える形に替えて、替えたことを伝える');
      expect(note).not.toContain('snow');
      const none = { choices: [], parts: [blank, { choices: ['photo'], text: '' }] };
      expect(answerNote(withShapes, none, true)).toBe('');
      // 例から始めて作り直すときは、書き出し済みでも型を選ぶ前にカードが出る
      expect(answerNote(withShapes, picked, false)).toBe(note);
      // 形の合わない回答（質問ごとの答えが無い）は formatAnswer が断る
      expect(answerNote(withShapes, { choices: ['shape-star'] }, true)).toBe('');
    });

    it('形だけを 1 問で聞いたときも、型が決まる前なら同じことを伝え、決まった後はいままでどおり（R4）', () => {
      const single = { ...question, options: [star, photo] };
      const usual = sampleAnswerNote([star], ['shape-star']);
      const early = answerNote(single, { choices: ['shape-star'] }, true);
      expect(early.startsWith(usual)).toBe(true);
      expect(early).toContain(
        'この形は、次に書き出すときに使う。この後に型を選んでもらう質問をするなら、選んでもらってから書き出す',
      );
      expect(answerNote(single, { choices: ['shape-star'] }, false)).toBe(usual);
      expect(answerNote(single, { choices: ['photo'] }, true)).toBe('');
    });
  });

  it('まとめた質問にも、元にした事例を添えない（決定 133）', () => {
    const withPresetValues: Question = {
      ...bundle,
      parts: [
        part('用途', { options: [{ label: '季節のイベント', value: 'preset-seasonal' }] }),
        part('雰囲気'),
      ],
    };
    const json = JSON.stringify(buildQuestionMessages(withPresetValues));
    expect(json).not.toContain('元にした事例');
    const seasonal = PRESETS.find((p) => p.id === 'seasonal');
    expect(seasonal?.examples).toEqual(expect.any(String));
    expect(json).not.toContain(String(seasonal?.examples));
  });

  it('前置き・質問ごとの見出し・質問文・選択肢・記述欄・送信ボタン 1 つを並べる', () => {
    const [, update] = buildQuestionMessages(bundle);
    expect(update).toEqual({
      version: '1.0',
      updateComponents: {
        surfaceId: 'q-toolu_02',
        components: [
          {
            id: 'root',
            component: 'Column',
            children: ['text', 'part0', 'divider1', 'part1', 'divider2', 'part2', 'submit'],
          },
          { id: 'text', component: 'Text', text: 'まず土台を教えてください' },
          { id: 'part0', component: 'Column', children: ['label0', 'text0', 'choices0', 'free0'] },
          { id: 'label0', component: 'Text', variant: 'caption', text: '用途' },
          { id: 'text0', component: 'Text', text: '用途は？' },
          {
            id: 'choices0',
            component: 'ChoicePicker',
            variant: 'mutuallyExclusive',
            displayStyle: 'chips',
            options: [
              { label: '夜', value: 'night' },
              { label: '夕方', value: 'dusk' },
            ],
            value: { '@path': '/parts/0/choices' },
          },
          {
            id: 'free0',
            component: 'TextField',
            label: '自由に書く（任意）',
            variant: 'longText',
            value: { '@path': '/parts/0/text' },
          },
          { id: 'divider1', component: 'Divider' },
          { id: 'part1', component: 'Column', children: ['label1', 'text1', 'choices1'] },
          { id: 'label1', component: 'Text', variant: 'caption', text: '雰囲気' },
          { id: 'text1', component: 'Text', text: '雰囲気は？' },
          {
            id: 'choices1',
            component: 'ChoicePicker',
            variant: 'mutuallyExclusive',
            displayStyle: 'chips',
            options: [
              { label: '夜', value: 'night' },
              { label: '夕方', value: 'dusk' },
            ],
            value: { '@path': '/parts/1/choices' },
          },
          { id: 'divider2', component: 'Divider' },
          { id: 'part2', component: 'Column', children: ['label2', 'text2', 'free2'] },
          { id: 'label2', component: 'Text', variant: 'caption', text: '機能' },
          { id: 'text2', component: 'Text', text: '機能は？' },
          {
            id: 'free2',
            component: 'TextField',
            label: '自由に書く（任意）',
            variant: 'longText',
            value: { '@path': '/parts/2/text' },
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
                context: { questionId: 'toolu_02', parts: { '@path': '/parts' } },
              },
            },
          },
        ],
      },
    });
  });

  it('複数選択の質問は multipleSelection', () => {
    const multi = buildQuestionMessages({
      ...bundle,
      parts: [part('a', { multiple: true }), part('b')],
    });
    expect(JSON.stringify(multi[1])).toContain(
      '"id":"choices0","component":"ChoicePicker","variant":"multipleSelection"',
    );
    expect(JSON.stringify(multi[1])).toContain(
      '"id":"choices1","component":"ChoicePicker","variant":"mutuallyExclusive"',
    );
  });

  it('A2UI で処理でき、質問ごとの空の回答をデータの初期値にする', () => {
    const processor = new MessageProcessor([basicCatalog]);
    expect(() => processor.processMessages(buildQuestionMessages(bundle))).not.toThrow();
    const surface = processor.model.getSurface(surfaceIdFor(bundle));
    expect(surface?.dataModel.get('/')).toEqual({
      parts: [
        { choices: [], text: '' },
        { choices: [], text: '' },
        { choices: [], text: '' },
      ],
    });
  });

  it('本物の A2UI で、質問ごとの欄に入れた値が送信のアクションで質問ごとの回答として届く', async () => {
    const processor = new MessageProcessor([basicCatalog]);
    const messages = buildQuestionMessages(bundle);
    processor.processMessages(messages);
    const surface = processor.model.getSurface(surfaceIdFor(bundle));
    if (surface === undefined) throw new Error('surface がない');
    surface.dataModel.set('/parts/0/choices', ['night']);
    surface.dataModel.set('/parts/0/text', '子ども向け');
    surface.dataModel.set('/parts/2/text', '花火');
    const submit = messages[1]?.updateComponents?.components.find(
      (c) => c.id === 'submit',
    ) as unknown as {
      action: Parameters<DataContext['resolveAction']>[0];
    };
    const resolved = (await new DataContext(surface, '/').resolveAction(submit.action, {
      userActivation: true,
    })) as { event: { name: string; context: Record<string, unknown> } };
    const answer = answerFromAction(resolved.event);
    expect(answer).toEqual({
      questionId: 'toolu_02',
      choices: [],
      text: '',
      parts: [
        { choices: ['night'], text: '子ども向け' },
        { choices: [], text: '' },
        { choices: [], text: '花火' },
      ],
    });
    expect(formatAnswer(bundle, answer as NonNullable<typeof answer>)).toEqual({
      ok: true,
      text: '用途: 夜 / 子ども向け\n雰囲気: お任せ\n機能: 花火',
    });
  });

  it('送信のアクションから質問ごとの回答を取り出す（形の崩れた値は空として扱う）', () => {
    expect(
      answerFromAction({
        name: 'answer',
        context: {
          questionId: 'toolu_02',
          parts: [{ choices: ['night', 2], text: ' 子ども向け ' }, { choices: 'x', text: 1 }, null],
        },
      }),
    ).toEqual({
      questionId: 'toolu_02',
      choices: [],
      text: '',
      parts: [
        { choices: ['night'], text: '子ども向け' },
        { choices: [], text: '' },
        { choices: [], text: '' },
      ],
    });
  });

  describe('formatAnswer', () => {
    const empty = { choices: [], text: '' };
    const shape = { ok: false, error: '回答の形が正しくありません' };

    it('質問ごとに「見出し: 答え」の行にし、空欄は「お任せ」にする', () => {
      expect(
        formatAnswer(bundle, {
          choices: [],
          text: '',
          parts: [
            { choices: ['night'], text: '子ども向け' },
            empty,
            { choices: [], text: '見つけるゲームと花火' },
          ],
        }),
      ).toEqual({
        ok: true,
        text: '用途: 夜 / 子ども向け\n雰囲気: お任せ\n機能: 見つけるゲームと花火',
      });
      const multi = { ...bundle, parts: [part('機能', { multiple: true }), part('b')] };
      expect(
        formatAnswer(multi, {
          choices: [],
          text: '',
          parts: [{ choices: ['night', 'dusk'], text: '' }, empty],
        }),
      ).toEqual({ ok: true, text: '機能: 夜、夕方\nb: お任せ' });
    });

    it('全部空欄（空白だけを含む）なら断る', () => {
      expect(
        formatAnswer(bundle, {
          choices: [],
          text: '',
          parts: [empty, { choices: [], text: '  ' }, empty],
        }),
      ).toEqual({ ok: false, error: '選択肢を選ぶか、自由に書いてください' });
    });

    it.each([
      ['回答の数が足りない', { choices: [], text: '', parts: [empty, empty] }],
      ['回答の数が多い', { choices: [], text: '', parts: [empty, empty, empty, empty] }],
      ['parts が無い', { choices: ['night'], text: '' }],
      [
        '外側に選択がある',
        { choices: ['night'], text: '', parts: [{ choices: ['night'], text: '' }, empty, empty] },
      ],
      [
        '外側に記述がある',
        { choices: [], text: 'あ', parts: [{ choices: ['night'], text: '' }, empty, empty] },
      ],
      [
        '質問に無い選択肢',
        { choices: [], text: '', parts: [{ choices: ['x'], text: '' }, empty, empty] },
      ],
      [
        '単一選択に 2 つ',
        { choices: [], text: '', parts: [{ choices: ['night', 'dusk'], text: '' }, empty, empty] },
      ],
      [
        '自由記述できない質問への記述',
        { choices: [], text: '', parts: [empty, { choices: [], text: '森' }, empty] },
      ],
    ])('%s は形の誤り', (_label, answer) => {
      expect(formatAnswer(bundle, answer)).toEqual(shape);
    });

    it('どれかの記述が 2001 文字以上なら断る（2000 文字までは受け付ける）', () => {
      const withText = (text: string) => ({
        choices: [],
        text: '',
        parts: [{ choices: [], text }, empty, empty],
      });
      expect(formatAnswer(bundle, withText('あ'.repeat(2000)))).toEqual({
        ok: true,
        text: `用途: ${'あ'.repeat(2000)}\n雰囲気: お任せ\n機能: お任せ`,
      });
      expect(formatAnswer(bundle, withText('あ'.repeat(2001)))).toEqual({
        ok: false,
        error: '2000 文字以内で書いてください',
      });
    });

    it('記述の改行（と続く空白）は空白 1 つにして、質問ごとに 1 行にする', () => {
      expect(
        formatAnswer(bundle, {
          choices: [],
          text: '',
          parts: [{ choices: ['night'], text: '子ども向け\n  屋外\r\n\n夜' }, empty, empty],
        }),
      ).toEqual({ ok: true, text: '用途: 夜 / 子ども向け 屋外 夜\n雰囲気: お任せ\n機能: お任せ' });
    });

    it('記述の長さは改行を空白にする前の長さで数える', () => {
      // 改行を除くと 2000 文字以内でも、送った記述が 2001 文字以上なら断る
      const text = `${'あ'.repeat(1000)}${'\n'.repeat(100)}${'い'.repeat(901)}`;
      expect(text.length).toBe(2001);
      expect(
        formatAnswer(bundle, {
          choices: [],
          text: '',
          parts: [{ choices: [], text }, empty, empty],
        }),
      ).toEqual({
        ok: false,
        error: '2000 文字以内で書いてください',
      });
    });

    it('選択肢の文言に改行があっても、質問ごとに 1 行にする', () => {
      const tricky = {
        ...bundle,
        parts: [
          part('用途', { options: [{ label: '夜\n雰囲気: 明るい', value: 'night' }] }),
          part('雰囲気'),
        ],
      };
      expect(
        formatAnswer(tricky, {
          choices: [],
          text: '',
          parts: [{ choices: ['night'], text: '' }, empty],
        }),
      ).toEqual({ ok: true, text: '用途: 夜 雰囲気: 明るい\n雰囲気: お任せ' });
    });

    it('1 つの質問で同じ選択肢を 2 回送ると形の誤り', () => {
      const multi = { ...bundle, parts: [part('a', { multiple: true }), part('b')] };
      expect(
        formatAnswer(multi, {
          choices: [],
          text: '',
          parts: [{ choices: ['night', 'night'], text: '' }, empty],
        }),
      ).toEqual(shape);
    });

    it('1 問の質問にまとめた形の回答を送ると形の誤り', () => {
      expect(formatAnswer(question, { choices: ['night'], text: '', parts: [] })).toEqual(shape);
    });
  });
});
