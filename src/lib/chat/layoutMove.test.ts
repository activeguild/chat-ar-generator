import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import type { Ar360Config } from '../ar360/config';
import type { Question } from '../projects/types';
import { layoutMoveNote, tellLayoutMove } from './layoutMove';

const manual: Ar360Config = {
  ...editConfig,
  layout: { type: 'manual' },
  objects: editConfig.objects.map((o, i) => ({ ...o, azimuth: i * 90, distance: 5 })),
};
const question: Question = {
  id: 'q1',
  text: 'どの並べ方にしますか？',
  options: [
    { label: 'らせん', value: 'layout-spiral' },
    { label: 'おまかせ', value: 'any' },
  ],
  multiple: false,
  allowText: true,
  image: false,
};
const picked = ['layout-spiral'];
const told =
  'どの並べ方にしますか？ いまは物を 1 つずつ好きな場所に置いているので、並べ方を選ぶと、置いた場所が変わります。';

describe('手で置いた物の並べ方を変える質問（layout-choice-samples.md の R4・R5）', () => {
  it('いまの並べ方が「1 つずつ場所を決める」なら、位置が変わることを質問の文に足す', () => {
    expect(tellLayoutMove(question, manual)).toEqual({ ...question, text: told });
  });

  it('ほかの並べ方・画像トラッキング・書き出し前・並べ方を選ばない質問は変えない', () => {
    for (const config of [editConfig, itConfig, null]) {
      expect(tellLayoutMove(question, config)).toBe(question);
    }
    const other = { ...question, options: [{ label: '手で置く', value: 'layout-manual' }] };
    expect(tellLayoutMove(other, manual)).toBe(other);
  });

  it('伝えた質問への答えには、もう一度聞かなくてよいことを Claude に伝える', () => {
    expect(layoutMoveNote({ ...question, text: told }, picked, manual)).toBe(
      '\n（並べ方を変えると手で置いた位置が変わることは、質問の画面で伝えてある。もう一度確かめずに書き出してよい）',
    );
  });

  it('質問を出した後に手で置いたときは、並べ方を変えずに確かめさせる', () => {
    expect(layoutMoveNote(question, picked, manual)).toBe(
      '\n（質問を出した後に、ユーザーが編集画面で物を 1 つずつ置いた。並べ方を変えるとその位置が変わることをまだ伝えていないので、この返答では並べ方を変えずに、変えてよいかを文で確かめる）',
    );
  });

  it('手で置いていなければ、何も伝えない', () => {
    for (const config of [editConfig, itConfig, null]) {
      expect(layoutMoveNote(question, picked, config)).toBe('');
    }
  });

  it('見本の並べ方を選んでいない答え（おまかせ・見本の無い並べ方・自由記述だけ・答えずに任せた）には、何も伝えない', () => {
    for (const choices of [['any'], ['layout-manual'], []]) {
      expect(layoutMoveNote({ ...question, text: told }, choices, manual)).toBe('');
      expect(layoutMoveNote(question, choices, manual)).toBe('');
    }
  });
});
