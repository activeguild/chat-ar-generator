import { describe, expect, it } from 'vitest';
import { APP_NAME, tabTitle } from './tabTitle';

const BASE = { title: '星を見つけよう', thinking: false, failed: false, asked: false };

describe('tabTitle', () => {
  it('ふだんは、プロジェクトのタイトルとアプリの名前を出す', () => {
    expect(tabTitle(BASE, false)).toBe('星を見つけよう | chat-ar-generator');
    expect(APP_NAME).toBe('chat-ar-generator');
  });

  it('タイトルがまだ無ければ「無題」にする', () => {
    expect(tabTitle({ ...BASE, title: null }, false)).toBe('無題 | chat-ar-generator');
  });

  it('待っている間は「考え中…」を付け、まだ見ていない返答の印より優先する', () => {
    const state = { ...BASE, thinking: true };
    expect(tabTitle(state, false)).toBe('考え中… 星を見つけよう | chat-ar-generator');
    expect(tabTitle(state, true)).toBe('考え中… 星を見つけよう | chat-ar-generator');
  });

  it.each([
    ['返答', {}, '● 返答あり '],
    ['質問', { asked: true }, '● 質問あり '],
    ['失敗', { failed: true }, '● 要確認 '],
    ['質問が残っている失敗', { asked: true, failed: true }, '● 要確認 '],
  ])('まだ見ていない%sは、印を付ける', (_name, state, mark) => {
    expect(tabTitle({ ...BASE, ...state }, true)).toBe(`${mark}星を見つけよう | chat-ar-generator`);
  });

  it('見た後は、質問・失敗が残っていても印を付けない', () => {
    expect(tabTitle({ ...BASE, asked: true, failed: true }, false)).toBe(
      '星を見つけよう | chat-ar-generator',
    );
  });
});
