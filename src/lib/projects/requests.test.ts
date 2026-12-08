import { describe, expect, it } from 'vitest';
import { parseEditRequest, parseMessageRequest } from './requests';

describe('parseMessageRequest', () => {
  it('開始・再送・書き込み・回答を受け付ける', () => {
    expect(parseMessageRequest({ kind: 'start' })).toEqual({ kind: 'start' });
    expect(parseMessageRequest({ kind: 'retry' })).toEqual({ kind: 'retry' });
    expect(parseMessageRequest({ kind: 'text', text: 'a'.repeat(2000) })).toEqual({
      kind: 'text',
      text: 'a'.repeat(2000),
    });
    const answer = { kind: 'answer', questionId: 'q', choices: ['a'], text: '' };
    expect(parseMessageRequest(answer)).toEqual(answer);
  });

  it('知らない種類・余分な項目・長すぎる値は null', () => {
    expect(parseMessageRequest({ kind: 'upload' })).toBeNull();
    expect(parseMessageRequest({ kind: 'start', extra: 1 })).toBeNull();
    expect(parseMessageRequest({ kind: 'text', text: 'a'.repeat(2001) })).toBeNull();
    expect(parseMessageRequest({ kind: 'text' })).toBeNull();
    const answer = { kind: 'answer', questionId: 'q', choices: [], text: '' };
    expect(parseMessageRequest({ ...answer, questionId: 'q'.repeat(201) })).toBeNull();
    expect(parseMessageRequest({ ...answer, questionId: 'q'.repeat(200) })).not.toBeNull();
    // 質問の選択肢・記述の上限は formatAnswer が「回答の形」として見る。ここは極端に大きい本文だけを断る
    expect(parseMessageRequest({ ...answer, choices: Array(101).fill('a') })).toBeNull();
    expect(parseMessageRequest({ ...answer, choices: Array(100).fill('a') })).not.toBeNull();
    expect(parseMessageRequest({ ...answer, choices: ['a'.repeat(1001)] })).toBeNull();
    expect(parseMessageRequest({ ...answer, choices: ['a'.repeat(1000)] })).not.toBeNull();
    expect(parseMessageRequest({ ...answer, text: 'a'.repeat(100_001) })).toBeNull();
    expect(parseMessageRequest({ ...answer, text: 'a'.repeat(100_000) })).not.toBeNull();
    expect(parseMessageRequest(null)).toBeNull();
  });
});

describe('parseEditRequest', () => {
  it('対象・版・設定を受け付ける（設定の中身はここでは見ない）', () => {
    expect(parseEditRequest({ target: 'lp', baseVersion: 0, config: { x: 1 } })).toEqual({
      target: 'lp',
      baseVersion: 0,
      config: { x: 1 },
    });
    expect(parseEditRequest({ target: 'scene', baseVersion: 3, config: null })).toEqual({
      target: 'scene',
      baseVersion: 3,
      config: null,
    });
  });

  it('知らない対象・負や小数の版・余分な項目は null', () => {
    expect(parseEditRequest({ target: 'ui', baseVersion: 1, config: {} })).toBeNull();
    expect(parseEditRequest({ target: 'lp', baseVersion: -1, config: {} })).toBeNull();
    expect(parseEditRequest({ target: 'lp', baseVersion: 1.5, config: {} })).toBeNull();
    expect(parseEditRequest({ target: 'lp', baseVersion: '1', config: {} })).toBeNull();
    expect(parseEditRequest({ target: 'lp', baseVersion: 1, config: {}, x: 1 })).toBeNull();
    expect(parseEditRequest({ baseVersion: 1, config: {} })).toBeNull();
    expect(parseEditRequest(null)).toBeNull();
  });
});
