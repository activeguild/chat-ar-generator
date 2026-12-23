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

  it('この回に AI の発言が無ければ、前の回の発言には印を付けず、決まった文を足して印を付ける', () => {
    const timeline: TimelineItem[] = [
      { kind: 'assistant', text: '前の回' },
      { kind: 'user', text: 'お願い' },
    ];
    const updated = { kind: 'assistant', text: 'プレビューを更新しました', published: true };
    expect(markPublished(timeline, 1)).toStrictEqual([...timeline, updated]);
    expect(markPublished(timeline, 1, ['背景'])).toStrictEqual([
      ...timeline,
      { ...updated, changes: ['背景'] },
    ]);
  });

  it('from がちょうど AI の発言の位置なら、その発言も含める', () => {
    const timeline: TimelineItem[] = [{ kind: 'assistant', text: 'できました' }];
    expect(markPublished(timeline, 0)).toEqual([
      { kind: 'assistant', text: 'できました', published: true },
    ]);
    // 1 つ後ろからなら、この回の発言ではない
    expect(markPublished(timeline, 1)[0]).toEqual(timeline[0]);
  });

  it('変わった所があれば、印と一緒に残す（返答・質問とも。空も「変わっていない」として残す）', () => {
    const answer: TimelineItem[] = [{ kind: 'assistant', text: 'できました' }];
    expect(markPublished(answer, 0, ['背景'])).toEqual([
      { kind: 'assistant', text: 'できました', published: true, changes: ['背景'] },
    ]);
    expect(markPublished([{ kind: 'question', question, answer: null }], 0, [])).toEqual([
      { kind: 'question', question, answer: null, published: true, changes: [] },
    ]);
    // toEqual は、値が undefined の項目が増えても通ってしまう
    expect(markPublished(answer, 0)).toStrictEqual([
      { kind: 'assistant', text: 'できました', published: true },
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

  it('前の版の背景が、色で描く背景から近い景色に置き換わっていたら、「背景」も変わったと返す', () => {
    const config = { ...editConfig, background: { type: 'scene', scene: 'beach-day' } } as const;
    const version = { version: 1, savedAt: '2026-12-23T00:00:00.000Z', label: '', config };
    const replaced = { ...version, sceneReplaced: true } as const;
    const before = { config, needsRetry: false, timeline: [] };
    expect(
      publishedChanges({ ...before, publishedVersion: 1, versions: [replaced] }, config),
    ).toEqual(['背景']);
    // 手の編集の確定・前の内容に戻した直後は、その版がまだ versions に無い
    expect(
      publishedChanges({ ...before, publishedVersion: 2, versions: [replaced] }, config),
    ).toEqual([]);
    // 置き換えた後に書き出した版があれば、その版と比べる
    expect(
      publishedChanges(
        { ...before, publishedVersion: 2, versions: [replaced, { ...version, version: 2 }] },
        config,
      ),
    ).toEqual([]);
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
