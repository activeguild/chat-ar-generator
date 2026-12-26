import { describe, expect, it } from 'vitest';
import type { Question, TimelineItem, VersionSummary } from '../projects/types';
import { undoTarget } from './undoTarget';

const version = (n: number, note?: string): VersionSummary => ({
  version: n,
  savedAt: '2026-12-26T00:00:00.000Z',
  label: `発言 ${n}`,
  ...(note !== undefined && { note }),
});
const user = (text: string): TimelineItem => ({ kind: 'user', text });
const reply = (changes?: string[]): TimelineItem => ({
  kind: 'assistant',
  text: '直しました',
  published: true,
  ...(changes && { changes }),
});
const question: Question = {
  id: 'q1',
  text: '次は?',
  options: [],
  multiple: false,
  allowText: true,
  image: false,
};
const project = (timeline: TimelineItem[], versions = [version(3), version(2), version(1)]) => ({
  timeline,
  versions,
});

describe('undoTarget', () => {
  it('いちばん新しい回の、変わった所のある発言と、その 1 つ前の版を返す', () => {
    const timeline = [user('夕方に'), reply(['背景']), user('明るく'), reply(['物の色（3 個）'])];
    expect(undoTarget(project(timeline))).toEqual({ index: 3, version: 2 });
  });

  it('1 回の返答で何度も書き出して番号が飛んでいても、残っている 1 つ前の版を返す', () => {
    const timeline = [user('季節を変えて'), reply(['背景'])];
    expect(undoTarget(project(timeline, [version(3), version(1)]))).toEqual({
      index: 1,
      version: 1,
    });
  });

  it('質問で終わった回と、その後に失敗が続いた回でも返す', () => {
    const asked: TimelineItem = {
      kind: 'question',
      question,
      answer: null,
      published: true,
      changes: ['背景'],
    };
    expect(undoTarget(project([user('夕方に'), asked]))).toEqual({ index: 1, version: 2 });
    const failed: TimelineItem = { kind: 'error', text: '断られました' };
    expect(undoTarget(project([user('夕方に'), reply(['背景']), failed]))).toEqual({
      index: 1,
      version: 2,
    });
  });

  it('その後にユーザーが何か送った・知らせが入ったら返さない', () => {
    const later: TimelineItem = { kind: 'assistant', text: 'はい' };
    expect(undoTarget(project([reply(['背景']), user('これは何?'), later]))).toBeNull();
    const notice: TimelineItem = { kind: 'notice', text: '画像を受け取りました' };
    expect(undoTarget(project([reply(['背景']), notice]))).toBeNull();
  });

  it('再送した回が、変わった所を出さずに書き出し直していたら返さない（1 つ前の版は変更の後の内容）', () => {
    const failed: TimelineItem = { kind: 'error', text: '時間切れ' };
    expect(undoTarget(project([user('夕方に'), reply(['背景']), failed, reply()]))).toBeNull();
  });

  it('答え終えた質問は、答えた後の回のものとみなして返さない', () => {
    const answered: TimelineItem = {
      kind: 'question',
      question,
      answer: '夜',
      published: true,
      changes: ['背景'],
    };
    expect(undoTarget(project([answered, user('夜')]))).toBeNull();
  });

  it('変わった所が無い・出さない回と、会話が空のときは返さない', () => {
    expect(undoTarget(project([user('同じで'), reply([])]))).toBeNull();
    expect(undoTarget(project([user('作って'), reply()]))).toBeNull();
    expect(undoTarget(project([]))).toBeNull();
  });

  it('戻す先の版が無い・前の作りの版なら返さない', () => {
    const timeline = [user('夕方に'), reply(['背景'])];
    expect(undoTarget(project(timeline, [version(2)]))).toBeNull();
    expect(undoTarget(project(timeline, [version(2), version(1, '背景が替わります')]))).toBeNull();
  });
});
