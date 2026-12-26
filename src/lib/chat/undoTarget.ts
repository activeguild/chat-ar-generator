import type { ProjectView } from '../projects/types';

/** ボタンを出した後に書き出しが進んでいて、間に入った変更を消さないように断ったときの文 */
export const STALE_UNDO = 'この後に内容が変わったため、戻しませんでした。戻す版を選んでください';

export type UndoTarget = {
  /** 会話の中の、「この変更を元に戻す」を下に出す発言の位置 */
  index: number;
  /** 戻す先の版 */
  version: number;
};

/**
 * いちばん新しい回の変更を元に戻せるなら、その発言の位置と戻す先の版（docs/specs/chat-undo-change.md）。戻せなければ null。
 * その後にユーザーが何か送ると、手の編集なども挟まって「1 つ前の版」がこの変更の前とは限らなくなるので、出さない
 */
export function undoTarget({
  timeline,
  versions,
}: Pick<ProjectView, 'timeline' | 'versions'>): UndoTarget | null {
  // 再送した回は、ユーザーの吹き出しが増えずに版だけが増えることがあるので、最後に書き出した発言だけを見る
  const index = timeline.findLastIndex(
    (item) => item.kind === 'user' || item.kind === 'notice' || 'published' in item,
  );
  const item = timeline[index];
  if (item?.kind !== 'assistant' && item?.kind !== 'question') return null;
  if (item.changes === undefined || item.changes.length === 0) return null;
  const previous = versions[1];
  // 前の作りの版に戻すと、頼んでいない所も変わる
  if (previous === undefined || previous.note !== undefined) return null;
  return { index, version: previous.version };
}
