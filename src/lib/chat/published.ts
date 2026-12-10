import type { TimelineItem } from '../projects/types';

/**
 * AI が書き出した回の、AI の最後の発言（返答か質問）に印を付けた会話を返す。
 * from はその回の最初の位置（前の回の発言には付けない）
 */
export function markPublished(timeline: TimelineItem[], from: number): TimelineItem[] {
  for (let index = timeline.length - 1; index >= from; index--) {
    const item = timeline[index] as TimelineItem;
    if (item.kind === 'assistant' || item.kind === 'question') {
      return timeline.with(index, { ...item, published: true });
    }
  }
  return timeline;
}
