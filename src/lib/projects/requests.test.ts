import { describe, expect, it } from 'vitest';
import {
  parseCreateRequest,
  parseEditRequest,
  parseMessageRequest,
  parseRestoreRequest,
} from './requests';

describe('parseCreateRequest', () => {
  it('例の id だけを受け付ける', () => {
    expect(parseCreateRequest({ example: 'starHunt' })).toEqual({ example: 'starHunt' });
    for (const value of [null, {}, { example: 'none' }, { example: 'starHunt', extra: 1 }, 'a']) {
      expect(parseCreateRequest(value)).toBeNull();
    }
  });
});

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

  it('まとめた質問への回答（質問ごとの選択と記述）を受け付ける', () => {
    const answer = {
      kind: 'answer',
      questionId: 'q',
      choices: [],
      text: '',
      parts: [
        { choices: ['a'], text: '' },
        { choices: [], text: '森' },
      ],
    };
    expect(parseMessageRequest(answer)).toEqual(answer);
  });

  it('まとめた質問への回答の、極端に大きい本文・余分な項目は null', () => {
    const answer = { kind: 'answer', questionId: 'q', choices: [], text: '' };
    const part = { choices: [], text: '' };
    // 質問の数との食い違いは formatAnswer が「回答の形」として見る
    expect(parseMessageRequest({ ...answer, parts: Array(11).fill(part) })).toBeNull();
    expect(parseMessageRequest({ ...answer, parts: Array(10).fill(part) })).toEqual({
      ...answer,
      parts: Array(10).fill(part),
    });
    expect(
      parseMessageRequest({ ...answer, parts: [{ ...part, choices: Array(101).fill('a') }] }),
    ).toBeNull();
    expect(
      parseMessageRequest({ ...answer, parts: [{ ...part, choices: ['a'.repeat(1001)] }] }),
    ).toBeNull();
    expect(
      parseMessageRequest({ ...answer, parts: [{ ...part, text: 'a'.repeat(100_001) }] }),
    ).toBeNull();
    expect(
      parseMessageRequest({ ...answer, parts: [{ ...part, text: 'a'.repeat(100_000) }] }),
    ).toEqual({ ...answer, parts: [{ ...part, text: 'a'.repeat(100_000) }] });
    expect(parseMessageRequest({ ...answer, parts: [{ ...part, extra: 1 }] })).toBeNull();
    expect(parseMessageRequest({ ...answer, parts: [{ choices: [] }] })).toBeNull();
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

describe('parseRestoreRequest', () => {
  it('1 以上の整数の版だけを受け付ける', () => {
    expect(parseRestoreRequest({ version: 1 })).toEqual({ version: 1 });
    for (const value of [null, {}, { version: 0 }, { version: 1.5 }, { version: '1' }]) {
      expect(parseRestoreRequest(value)).toBeNull();
    }
    expect(parseRestoreRequest({ version: 1, config: {} })).toBeNull();
  });
});
