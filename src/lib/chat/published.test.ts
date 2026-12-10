import { describe, expect, it } from 'vitest';
import type { TimelineItem } from '../projects/types';
import { markPublished } from './published';

const question = {
  id: 'q',
  text: '次は？',
  options: [],
  multiple: false,
  allowText: true,
  image: false,
};

describe('markPublished', () => {
  it('この回（from 以降）の AI の最後の返答に印を付ける', () => {
    const timeline: TimelineItem[] = [
      { kind: 'assistant', text: '前の回' },
      { kind: 'user', text: 'お願い' },
      { kind: 'assistant', text: '書き出します' },
      { kind: 'assistant', text: 'できました' },
      { kind: 'notice', text: 'お知らせ' },
    ];
    expect(markPublished(timeline, 1)).toEqual([
      { kind: 'assistant', text: '前の回' },
      { kind: 'user', text: 'お願い' },
      { kind: 'assistant', text: '書き出します' },
      { kind: 'assistant', text: 'できました', published: true },
      { kind: 'notice', text: 'お知らせ' },
    ]);
  });

  it('最後の発言が質問なら、質問に印を付ける', () => {
    const timeline: TimelineItem[] = [
      { kind: 'assistant', text: 'できました' },
      { kind: 'question', question, answer: null },
    ];
    expect(markPublished(timeline, 0)).toEqual([
      { kind: 'assistant', text: 'できました' },
      { kind: 'question', question, answer: null, published: true },
    ]);
  });

  it('この回に AI の発言が無ければ、前の回の発言には印を付けない', () => {
    const timeline: TimelineItem[] = [
      { kind: 'assistant', text: '前の回' },
      { kind: 'user', text: 'お願い' },
    ];
    expect(markPublished(timeline, 1)).toEqual(timeline);
  });

  it('from がちょうど AI の発言の位置なら、その発言も含める', () => {
    const timeline: TimelineItem[] = [{ kind: 'assistant', text: 'できました' }];
    expect(markPublished(timeline, 0)).toEqual([
      { kind: 'assistant', text: 'できました', published: true },
    ]);
    expect(markPublished(timeline, 1)).toEqual(timeline);
  });

  it('渡した会話は書き換えない', () => {
    const timeline: TimelineItem[] = [{ kind: 'assistant', text: 'できました' }];
    markPublished(timeline, 0);
    expect(timeline).toEqual([{ kind: 'assistant', text: 'できました' }]);
  });
});
