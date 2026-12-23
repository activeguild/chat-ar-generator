import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import type { TimelineItem } from '../projects/types';
import { markPublished, publishedChanges } from './published';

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

  it('変わった所があれば、印と一緒に残す（返答・質問とも。空も「変わっていない」として残す）', () => {
    const answer: TimelineItem[] = [{ kind: 'assistant', text: 'できました' }];
    expect(markPublished(answer, 0, ['空の色'])).toEqual([
      { kind: 'assistant', text: 'できました', published: true, changes: ['空の色'] },
    ]);
    expect(markPublished([{ kind: 'question', question, answer: null }], 0, [])).toEqual([
      { kind: 'question', question, answer: null, published: true, changes: [] },
    ]);
    // toEqual は、値が undefined の項目が増えても通ってしまう
    expect(markPublished(answer, 0)).toStrictEqual([
      { kind: 'assistant', text: 'できました', published: true },
    ]);
  });

  it('発言が無いまま書き出し直した回は、変わった所を伝えるために決まった文を足す', () => {
    const timeline: TimelineItem[] = [
      { kind: 'assistant', text: '前の回' },
      { kind: 'user', text: '暗くして' },
    ];
    expect(markPublished(timeline, 1, ['空の色'])).toEqual([
      ...timeline,
      {
        kind: 'assistant',
        text: 'プレビューを更新しました',
        published: true,
        changes: ['空の色'],
      },
    ]);
  });

  it('渡した会話は書き換えない', () => {
    const timeline: TimelineItem[] = [{ kind: 'assistant', text: 'できました' }];
    markPublished(timeline, 0);
    expect(timeline).toEqual([{ kind: 'assistant', text: 'できました' }]);
  });
});

describe('publishedChanges', () => {
  const after = { ...editConfig, title: '別' };

  it('回の前の設定と比べた、変わった所を返す', () => {
    const before = { config: editConfig, needsRetry: false, timeline: [] };
    expect(publishedChanges(before, after)).toEqual(['タイトル']);
    expect(publishedChanges(before, structuredClone(editConfig))).toEqual([]);
  });

  it('初めての書き出しと、前の回が途中で終わっていたとき（比べる元が分からない）は無し', () => {
    const before = { config: editConfig, needsRetry: false, timeline: [] };
    expect(publishedChanges({ ...before, config: null }, after)).toBeUndefined();
    expect(publishedChanges({ ...before, needsRetry: true }, after)).toBeUndefined();
    expect(publishedChanges(before, null)).toBeUndefined();
  });

  it('最後に書き出しを伝えた後に、失敗した・断られた回があれば無し。次に伝えた後はまた比べる', () => {
    const before = { config: editConfig, needsRetry: false };
    const done: TimelineItem = { kind: 'assistant', text: 'できました', published: true };
    const refused: TimelineItem = { kind: 'error', text: '応えられませんでした' };
    const talk: TimelineItem = { kind: 'assistant', text: 'はい' };
    expect(publishedChanges({ ...before, timeline: [done, refused] }, after)).toBeUndefined();
    expect(publishedChanges({ ...before, timeline: [done, refused, talk] }, after)).toBeUndefined();
    expect(publishedChanges({ ...before, timeline: [refused, talk] }, after)).toBeUndefined();
    expect(publishedChanges({ ...before, timeline: [refused, done, talk] }, after)).toEqual([
      'タイトル',
    ]);
  });
});
