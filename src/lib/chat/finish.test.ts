import { describe, expect, it } from 'vitest';
import { exampleConfig } from '../ar360/examples';
import type { Question } from '../projects/types';
import { canFinish, FINISH_NOTE, FINISH_TEXT, resolveAnswer } from './finish';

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

  it('まとめた質問は、空欄をお任せの行にする。全部空欄なら質問の行は出さない（R2）', () => {
    const one = { ...blank, parts: [{ choices: [], text: '店頭' }, blank], finish: true as const };
    expect(resolveAnswer(bundle, one, config)).toMatchObject({
      shown: `用途: 店頭\n場所: お任せ\n${FINISH_TEXT}`,
    });
    const none = { ...blank, parts: [blank, blank], finish: true as const };
    expect(resolveAnswer(bundle, none, config)).toMatchObject({ shown: FINISH_TEXT });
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
      '1 回で書き出す',
      // 種類の切り替えなど、この質問で選んだことを、任された分の決まりで打ち消さない
      'この回答を優先する',
      'この回答で変えると選んでいなければ変えない',
      'かざす画像がまだ無いとき',
      '編集画面で直したことは変えない',
      '事実は作らず',
      '同意をもらっていない画像は使わない',
      '環境音',
      'この返答では ask_user を呼ばず',
      // 失敗した後に続けて送った文は、この指示と同じ発言にまとまって届く
      '次にユーザーが何かを送ったら、この決まりは終わり',
    ]) {
      expect(FINISH_NOTE).toContain(part);
    }
  });
});
