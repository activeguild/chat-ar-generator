import type { ArConfig } from '../ar/config';
import type { ProjectData, TimelineItem } from '../projects/types';
import { changeSummary } from './changes';

/** Claude が何も言わずに書き出し直した回に出す文 */
const UPDATED = 'プレビューを更新しました';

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
  // 発言が無いと、変わった所を出す先が無い。伝えないと、次の回に「変わっていない」と誤って出る
  if (changes) {
    return [...timeline, { kind: 'assistant', text: UPDATED, published: true, changes }];
  }
  return timeline;
}

/**
 * その回の前（before）と比べた、変わった所（docs/specs/chat-change-summary.md）。比べる元が無ければ undefined。
 * 最後に書き出しを伝えた後に失敗した・断られた回があると、そこで変わった分が before に入っていて
 * 「変わっていない」と誤って伝えるので、比べない（needsRetry は、サーバーが途中で止まった回）
 */
export function publishedChanges(
  before: Pick<ProjectData, 'config' | 'needsRetry' | 'timeline'>,
  after: ArConfig | null,
): string[] | undefined {
  if (before.config === null || after === null || before.needsRetry) return undefined;
  const told = before.timeline.findLastIndex((item) => 'published' in item);
  if (before.timeline.slice(told + 1).some((item) => item.kind === 'error')) return undefined;
  return changeSummary(before.config, after);
}
