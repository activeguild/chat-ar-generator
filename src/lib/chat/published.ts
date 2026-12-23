import type { ArConfig } from '../ar/config';
import type { ProjectData, TimelineItem } from '../projects/types';
import { changeSummary } from './changes';

/**
 * AI が書き出した回の、AI の最後の発言（返答か質問）に印を付けた会話を返す。
 * from はその回の最初の位置（前の回の発言には付けない）。changes は前の内容から変わった所（出さない回は undefined）
 */
export function markPublished(
  timeline: TimelineItem[],
  from: number,
  changes?: string[],
): TimelineItem[] {
  for (let index = timeline.length - 1; index >= from; index--) {
    const item = timeline[index] as TimelineItem;
    if (item.kind === 'assistant' || item.kind === 'question') {
      return timeline.with(index, { ...item, published: true, ...(changes && { changes }) });
    }
  }
  return timeline;
}

/**
 * その回の前（before）と比べた、変わった所（docs/specs/chat-change-summary.md）。比べる元が無ければ undefined。
 * 前の回が失敗していたら、その回で変わった分が before に入っていて「変わっていない」と誤って伝えるので、比べない
 */
export function publishedChanges(
  before: Pick<ProjectData, 'config' | 'needsRetry'>,
  after: ArConfig | null,
): string[] | undefined {
  if (before.config === null || after === null || before.needsRetry) return undefined;
  return changeSummary(before.config, after);
}
