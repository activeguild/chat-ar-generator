import { describe, expect, it } from 'vitest';
import { exampleConfig } from '../ar360/examples';
import type { Question } from '../projects/types';
import {
  canFinish,
  closingText,
  FINISH_NOTE,
  FINISH_TEXT,
  NO_MORE_QUESTIONS,
  NO_QUESTIONS_FOR_IDEA,
  ONLY_QUESTIONS_FOR_IDEA,
  refuseQuestion,
  resolveAnswer,
  TARGET_AGAIN_FOR_IDEA,
} from './finish';

const question: Question = {
  id: 'q1',
  text: '背景の時間帯は？',
  options: [
    { label: '夜', value: 'night' },
    { label: '夕方', value: 'dusk' },
  ],
  multiple: false,
  allowText: true,
  image: false,
};
const bundle: Question = {
  ...question,
  options: [],
  parts: [
    { label: '用途', text: '何に使いますか？', options: [], multiple: false, allowText: true },
    { label: '場所', text: 'どこで使いますか？', options: [], multiple: false, allowText: true },
  ],
};
const config = exampleConfig('aquarium');
const blank = { choices: [], text: '' };
const shape = { ok: false, error: '回答の形が正しくありません' };

describe('canFinish（chat-leave-rest.md の R1）', () => {
  it('書き出した後の、画像などのカードではない質問だけ', () => {
    expect(canFinish(question, config)).toBe(true);
    expect(canFinish(bundle, config)).toBe(true);
    expect(canFinish(question, null)).toBe(false);
    expect(canFinish({ ...question, image: true }, config)).toBe(false);
  });
});

describe('resolveAnswer', () => {
  it('ふつうの送信は、答えのまま渡す（全部空欄なら断る。R7）', () => {
    expect(resolveAnswer(question, { choices: ['night'], text: '星も' }, config)).toEqual({
      ok: true,
      shown: '夜 / 星も',
      sent: '夜 / 星も',
    });
    expect(resolveAnswer(question, blank, config)).toEqual({
      ok: false,
      error: '選択肢を選ぶか、自由に書いてください',
    });
  });

  it('選んだ見本の値は Claude にだけ伝える', () => {
    const scenes = { ...question, options: [{ label: '桜並木', value: 'sakura-day' }] };
    const result = resolveAnswer(scenes, { choices: ['sakura-day'], text: '' }, config);
    expect(result).toMatchObject({ ok: true, shown: '桜並木' });
    expect(result).toHaveProperty('sent', expect.stringContaining('選んだ見本の景色の id'));
  });

  it('お任せで仕上げるときは、答えが無くても受け付け、指示を Claude にだけ伝える（R2〜R4）', () => {
    expect(resolveAnswer(question, { ...blank, finish: true }, config)).toEqual({
      ok: true,
      shown: '残りはお任せで仕上げてください',
      sent: `残りはお任せで仕上げてください${FINISH_NOTE}`,
    });
    expect(
      resolveAnswer(question, { choices: ['night'], text: '星も', finish: true }, config),
    ).toEqual({
      ok: true,
      shown: `夜 / 星も\n${FINISH_TEXT}`,
      sent: `夜 / 星も\n${FINISH_TEXT}${FINISH_NOTE}`,
    });
  });

  it('お任せで仕上げるときも、選んだ見本の値を Claude にだけ添える（pattern-choice-samples.md の R4）', () => {
    const patterns = { ...question, options: [{ label: '青海波', value: 'pattern-waves' }] };
    const result = resolveAnswer(
      patterns,
      { choices: ['pattern-waves'], text: '', finish: true },
      config,
    );
    expect(result).toMatchObject({ ok: true, shown: `青海波\n${FINISH_TEXT}` });
    expect(result).toHaveProperty('sent', expect.stringContaining('lp.pattern: waves。'));
    expect(result).toHaveProperty('sent', expect.stringContaining(FINISH_NOTE));
  });

  it('お任せで仕上げるときも、選んだ見本の値を Claude にだけ添える（photo-frame-choice-samples.md の R4）', () => {
    const frames = { ...question, options: [{ label: '桜のふち', value: 'frame-sakura' }] };
    const result = resolveAnswer(
      frames,
      { choices: ['frame-sakura'], text: '', finish: true },
      config,
    );
    expect(result).toMatchObject({ ok: true, shown: `桜のふち\n${FINISH_TEXT}` });
    expect(result).toHaveProperty('sent', expect.stringContaining('ui.photoFrame: sakura。'));
    expect(result).toHaveProperty('sent', expect.stringContaining(FINISH_NOTE));
  });

  it('お任せで仕上げるときも、選んだ登場の見本の値を Claude にだけ添える（entrance-choice-samples.md の R6）', () => {
    const entrances = { ...question, options: [{ label: '落ちてくる', value: 'appear-drop' }] };
    const result = resolveAnswer(
      entrances,
      { choices: ['appear-drop'], text: '', finish: true },
      config,
    );
    expect(result).toMatchObject({ ok: true, shown: `落ちてくる\n${FINISH_TEXT}` });
    expect(result).toHaveProperty('sent', expect.stringContaining('parts[].appear: drop。'));
    expect(result).toHaveProperty('sent', expect.stringContaining(FINISH_NOTE));
  });

  it('並べ方の見本を選んで任せたときは、型の値と、手で置いた位置の扱いを Claude にだけ添える（layout-choice-samples.md の R4）', () => {
    const layouts = { ...question, options: [{ label: 'らせん', value: 'layout-spiral' }] };
    const manual = { ...config, layout: { type: 'manual' } as const };
    const answer = { choices: ['layout-spiral'], text: '', finish: true as const };
    const result = resolveAnswer(layouts, answer, manual);
    expect(result).toMatchObject({ ok: true, shown: `らせん\n${FINISH_TEXT}` });
    for (const sent of ['layout.type: spiral。', 'この返答では並べ方を変えずに', FINISH_NOTE]) {
      expect(result).toHaveProperty('sent', expect.stringContaining(sent));
    }
  });

  it('季節・行事の見本を選んで任せたときも、セットの値を Claude にだけ添える（season-choice-samples.md の R4）', () => {
    const seasons = { ...question, options: [{ label: '雪', value: 'season-snow' }] };
    const answer = { choices: ['season-snow'], text: '', finish: true as const };
    const result = resolveAnswer(seasons, answer, config);
    expect(result).toMatchObject({ ok: true, shown: `雪\n${FINISH_TEXT}` });
    for (const sent of ['（選んだ見本の季節・行事のセット: ', FINISH_NOTE]) {
      expect(result).toHaveProperty('sent', expect.stringContaining(sent));
    }
  });

  it('LP の部品の見本を選んで任せたときは、部品の種類と、聞けないときの足し方を Claude にだけ添える（lp-part-choice-samples.md の R4）', () => {
    const parts = { ...question, options: [{ label: '応募の手順', value: 'lpblock-steps' }] };
    const answer = { choices: ['lpblock-steps'], text: '3 つで', finish: true as const };
    const result = resolveAnswer(parts, answer, config);
    expect(result).toMatchObject({ ok: true, shown: `応募の手順 / 3 つで\n${FINISH_TEXT}` });
    for (const sent of [
      'lp.blocks[].type: steps。',
      '残りを任されて聞けないときは、12 個に収まり、中身のそろっている部品だけを足し',
      '自由に書いた直しがあれば、そこだけは書かれたとおりにする',
      FINISH_NOTE,
    ]) {
      expect(result).toHaveProperty('sent', expect.stringContaining(sent));
    }
  });

  it('LP の見出しの飾りの見本を選んで任せたときも、選んだ値を Claude にだけ添える（lp-accent-choice-samples.md の R6）', () => {
    const marks = { ...question, options: [{ label: '蛍光ペン', value: 'lphead-marker' }] };
    const answer = { choices: ['lphead-marker'], text: '', finish: true as const };
    const result = resolveAnswer(marks, answer, config);
    expect(result).toMatchObject({ ok: true, shown: `蛍光ペン\n${FINISH_TEXT}` });
    expect(result).toHaveProperty('sent', expect.stringContaining('lp.headingMark: marker。'));
    const typed = { choices: ['lphead-marker'], text: '大きい見出しも' };
    const plain = resolveAnswer(marks, typed, config);
    expect(plain).toMatchObject({ ok: true, shown: '蛍光ペン / 大きい見出しも' });
    expect(plain).toHaveProperty(
      'sent',
      expect.stringMatching(
        /^蛍光ペン \/ 大きい見出しも\n（選んだ見本の lp\.headingMark: marker。/,
      ),
    );
  });

  it('見つけたときの光の見本を選んだ答えは、値を Claude にだけ添える（found-light-choice-samples.md の R4・R6）', () => {
    const lights = { ...question, options: [{ label: '広がる輪', value: 'foundlight-ripple' }] };
    const result = resolveAnswer(lights, { choices: ['foundlight-ripple'], text: '' }, config);
    expect(result).toMatchObject({ ok: true, shown: '広がる輪' });
    expect(result).toHaveProperty('sent', expect.stringContaining('features.foundLight: ripple。'));
    const typed = { choices: ['foundlight-ripple'], text: 'ゆっくりにして' };
    const both = resolveAnswer(lights, typed, config);
    expect(both).toMatchObject({ ok: true, shown: '広がる輪 / ゆっくりにして' });
    expect(both).toHaveProperty(
      'sent',
      expect.stringMatching(
        /^広がる輪 \/ ゆっくりにして\n（選んだ見本の features\.foundLight: ripple。.*自由に書いた直しがあれば、そこだけは書かれたとおりにする。/,
      ),
    );
  });

  it('押したときの演出の見本を選んだ答えは、値を Claude にだけ添える（tap-choice-samples.md の R4・R6）', () => {
    const taps = { ...question, options: [{ label: '紙吹雪', value: 'tapburst-confetti' }] };
    const result = resolveAnswer(taps, { choices: ['tapburst-confetti'], text: '' }, config);
    expect(result).toMatchObject({ ok: true, shown: '紙吹雪' });
    expect(result).toHaveProperty('sent', expect.stringContaining('features.tap: confetti。'));
  });

  it('まとめた質問は、空欄をお任せの行にする。全部空欄なら質問の行は出さない（R2）', () => {
    const one = { ...blank, parts: [{ choices: [], text: '店頭' }, blank], finish: true as const };
    expect(resolveAnswer(bundle, one, config)).toMatchObject({
      shown: `用途: 店頭\n場所: お任せ\n${FINISH_TEXT}`,
    });
    const none = { ...blank, parts: [blank, blank], finish: true as const };
    expect(resolveAnswer(bundle, none, config)).toMatchObject({ shown: FINISH_TEXT });
  });

  it('まとめた質問で選んだ形は、Claude にだけ値を添える（first-card-shape-samples.md の R4）', () => {
    const options = [{ label: 'きらきら', value: 'shape-star' }];
    const parts = [
      { label: '用途', text: '何に？', options: [], multiple: false, allowText: true },
      { label: 'オブジェクト', text: '何を？', options, multiple: true, allowText: true },
    ];
    const result = resolveAnswer(
      { ...bundle, parts },
      { ...blank, parts: [blank, { choices: ['shape-star'], text: '金色で' }] },
      null,
    );
    expect(result).toMatchObject({
      ok: true,
      shown: '用途: お任せ\nオブジェクト: きらきら / 金色で',
    });
    expect(result).toHaveProperty(
      'sent',
      expect.stringMatching(
        /^用途: お任せ\nオブジェクト: きらきら \/ 金色で\n（選んだ見本の形の shape: star。/,
      ),
    );
  });

  it('1 問で選んだ形に使い方を添えるのは、まだ書き出していないときだけ（first-card-shape-samples.md の R4）', () => {
    const single = { ...question, options: [{ label: '星', value: 'shape-star' }] };
    const sent = (current: typeof config | null) =>
      resolveAnswer(single, { choices: ['shape-star'], text: '' }, current);
    const early = expect.stringContaining('この形は、次に書き出すときに使う');
    expect(sent(null)).toHaveProperty('sent', early);
    expect(sent(config)).toHaveProperty('sent', expect.stringContaining('の shape: star。'));
    expect(sent(config)).not.toHaveProperty('sent', early);
  });

  it('まとめた質問で形を選んで残りを任せたときは、型を待たずに次の書き出しで使わせる（first-card-shape-samples.md の R4）', () => {
    const options = [{ label: '星', value: 'shape-star' }];
    const part = { text: '何を？', options, multiple: true, allowText: true };
    const parts = [
      { ...part, label: '用途', options: [] },
      { ...part, label: 'オブジェクト' },
    ];
    const answer = { ...blank, parts: [blank, { choices: ['shape-star'], text: '' }] };
    const result = resolveAnswer({ ...bundle, parts }, { ...answer, finish: true }, config);
    expect(result).toHaveProperty(
      'sent',
      expect.stringContaining(
        'この形は、次に書き出すときに使う。この後に型を選んでもらう質問をするなら、選んでもらってから書き出す。',
      ),
    );
    expect(result).toHaveProperty('sent', expect.stringMatching(/ask_user は呼ばない/));
  });

  it('長すぎる記述・質問に無い選択肢は、お任せでも断る', () => {
    expect(
      resolveAnswer(question, { choices: [], text: 'あ'.repeat(2001), finish: true }, config),
    ).toEqual({ ok: false, error: '2000 文字以内で書いてください' });
    expect(resolveAnswer(question, { choices: ['x'], text: '', finish: true }, config)).toEqual(
      shape,
    );
  });

  it('書き出す前・画像のカードのお任せは断る（R6）', () => {
    expect(resolveAnswer(question, { ...blank, finish: true }, null)).toEqual(shape);
    expect(resolveAnswer({ ...question, image: true }, { ...blank, finish: true }, config)).toEqual(
      shape,
    );
  });

  it('指示に、変えないこと・作らないこと・質問しないことを書く（R4）', () => {
    for (const part of [
      'この回答で選んだこと・書いたことを反映し',
      '1 回で書き出す',
      '編集画面で直したことは変えない',
      '事実は作らない',
      '画像・動画・声は頼まない',
      '足りない事実・素材があるものは入れずに',
      '次の返答で送るためのカードを出すと伝える',
      '同意をもらっていない画像は使わない',
      '環境音',
      '切り替えに同意をもらっていて（この回答での同意も含む）、要る素材も届いているときだけ変える',
      '次の返答で、使わなくなるものや要る素材を確かめてから切り替えると伝える',
      'ask_user は呼ばない',
      '2〜3 文で伝えて終える',
      // 失敗した後に続けて送った文は、この指示と同じ発言にまとまって届く
      '次にユーザーが何かを送ったら、この決まりは終わり',
    ]) {
      expect(FINISH_NOTE).toContain(part);
    }
  });

  it('質問を断る文は、任されたことを決めさせ、事実や素材は作らせない', () => {
    for (const part of [
      '任されて決められることは自分で決めて書き出してください',
      'ユーザーの回答と一緒に伝えた決まりのとおりにし',
      '同意をもらったものは進めてよい',
      '作らずに何が要るかを文で伝えてください',
    ]) {
      expect(NO_MORE_QUESTIONS).toContain(part);
    }
  });
});

describe('refuseQuestion', () => {
  const card = (labels: string[]): Question => ({
    ...question,
    options: [],
    parts: labels.map((label) => ({
      label,
      text: `${label}は？`,
      options: [],
      multiple: false,
      allowText: true,
    })),
  });
  const opening = card(['用途', '雰囲気', 'オブジェクト', '機能']);
  const target: Question = { ...question, options: [], image: true, purpose: 'target' };
  const none = { config: null, timeline: [], uploads: [] };

  it('残りを任された返答では、どの質問も断る（chat-leave-rest.md の R5）', () => {
    const bubble = { kind: 'user' as const, text: `夜\n${FINISH_TEXT}` };
    const made = { config, timeline: [bubble], uploads: [] };
    expect(refuseQuestion(made, question)).toBe(NO_MORE_QUESTIONS);
    expect(refuseQuestion(made, opening)).toBe(NO_MORE_QUESTIONS);
    expect(refuseQuestion(made, target)).toBe(NO_MORE_QUESTIONS);
  });

  it('書いた文から作るときは、最初の 4 問のカードだけを、書き出す前に限って通す（start-from-idea.md の R3・R8）', () => {
    expect(refuseQuestion(none, opening)).toBeNull();
    expect(refuseQuestion({ ...none, config }, opening)).toBe(NO_QUESTIONS_FOR_IDEA);
    for (const other of [
      question,
      bundle,
      card(['用途', '雰囲気', 'オブジェクト']),
      card(['用途', '雰囲気', 'オブジェクト', '場所']),
      null,
    ]) {
      expect(refuseQuestion(none, other)).toBe(ONLY_QUESTIONS_FOR_IDEA);
    }
  });

  it('書いた文から作るときも、かざす画像のカードは、届くまでに出し直しを 1 度だけ含めて通す（start-from-idea.md の R10）', () => {
    expect(refuseQuestion(none, target)).toBeNull();
    const lp: Question = { ...target, purpose: 'lp' };
    expect(refuseQuestion(none, lp)).toBe(ONLY_QUESTIONS_FOR_IDEA);
    expect(refuseQuestion({ ...none, config }, target)).toBe(NO_QUESTIONS_FOR_IDEA);
    const item = { kind: 'question' as const, question: target, answer: 'スマホの写真でもいい？' };
    const asked = { ...none, timeline: [item] };
    // 質問に答えた後の出し直しは 1 度だけ通す
    expect(refuseQuestion(asked, target)).toBeNull();
    // 形が違うだけのときも、出し直せることを伝える
    for (const next of [opening, question, null]) {
      expect(refuseQuestion(asked, next)).toBe(TARGET_AGAIN_FOR_IDEA);
    }
    expect(TARGET_AGAIN_FOR_IDEA).toContain('purpose: "target"');
    const again = { ...none, timeline: [item, item] };
    expect(refuseQuestion(again, target)).toBe(NO_QUESTIONS_FOR_IDEA);
    const image = { file: 'image-1.jpg', width: 1200, height: 1600, bytes: 1 };
    expect(refuseQuestion({ ...asked, uploads: [image] }, target)).toBeNull();
    const arrived = { ...asked, uploads: [{ ...image, target: { features: 900 } }] };
    expect(refuseQuestion(arrived, target)).toBe(NO_QUESTIONS_FOR_IDEA);
    // 頼めるものが残っていないときは、頼んでよいとは伝えない
    expect(NO_QUESTIONS_FOR_IDEA).not.toContain('呼べる');
    expect(ONLY_QUESTIONS_FOR_IDEA).toContain('purpose: "target"');
  });
});

describe('closingText', () => {
  it('残りを任された返答と、書いた文から作った返答で、締めの文を分ける', () => {
    const idea = { kind: 'user' as const, text: `作りたいもの: 花火。${FINISH_TEXT}` };
    const made = 'お任せで作りました。変えたいところがあれば、いつでも教えてください。';
    expect(closingText([idea])).toBe(made);
    expect(closingText([])).toBe(made);
    const left = { kind: 'user' as const, text: FINISH_TEXT };
    expect(closingText([idea, left, { kind: 'error', text: '失敗' }])).toBe(
      '残りの質問はここまでにしました。変えたいところがあれば、いつでも教えてください。',
    );
  });
});
