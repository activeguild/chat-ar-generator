import { describe, expect, it } from 'vitest';
import { parseMessageRequest } from './requests';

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
    expect(parseMessageRequest({ ...answer, choices: Array(9).fill('a') })).toBeNull();
    expect(parseMessageRequest({ ...answer, choices: Array(8).fill('a') })).not.toBeNull();
    expect(parseMessageRequest({ ...answer, choices: ['a'.repeat(41)] })).toBeNull();
    expect(parseMessageRequest({ ...answer, choices: ['a'.repeat(40)] })).not.toBeNull();
    expect(parseMessageRequest({ ...answer, text: 'a'.repeat(2001) })).toBeNull();
    expect(parseMessageRequest(null)).toBeNull();
  });
});
