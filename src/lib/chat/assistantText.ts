import type { TimelineItem } from '../projects/types';

/** かな・カタカナ・漢字 */
const JAPANESE = /[぀-ヿ㐀-鿿]/;

/** 隠した返答しか無かった回に、吹き出しの代わりに出す文 */
export const HIDDEN_REPLY = '（返答を表示できませんでした。もう一度送ってください）';
/** 同じく、書き出した回に出す文（書き出しは済んでいるので送り直しは促さない） */
export const HIDDEN_REPLY_PUBLISHED = 'プレビューを更新しました（返答の文は表示できませんでした）';

/**
 * Claude の返答の文。said は文を書いたか（ターンの成否はこちらで見る）、shown はチャットの吹き出しに出す文、
 * hidden は隠した塊があったか。日本語（かな・漢字）を 1 文字も含まない塊（text ブロック）は出さない。
 * Claude はツールを呼ぶ前に「Next: layout.」のような英語の段取りのメモを 1 つの塊で書くことがあり、
 * プロンプトで止めても止まらなかった（決定 130）。日本語を含む塊は、改行・英語の単語（タイトル案など）も
 * そのまま出す。Claude の会話の記録（history・セッション）には手を入れない
 */
export function assistantText(blocks: readonly { type: string; text?: string }[]): {
  said: boolean;
  hidden: boolean;
  shown: string;
} {
  const texts = blocks
    .flatMap((b) => (b.type === 'text' ? [(b.text ?? '').trim()] : []))
    .filter((t) => t.length > 0);
  const shown = texts.filter((t) => JAPANESE.test(t));
  return {
    said: texts.length > 0,
    hidden: shown.length < texts.length,
    shown: shown.join('\n'),
  };
}

/**
 * 隠した返答があり、この回（from 以降）に吹き出しも質問も無ければ、決まった文を足す。
 * 何も出ないと、ユーザーには答えが来たのか分からない（書き出しの印を付ける先も無くなる）
 */
export function withHiddenReply(
  timeline: TimelineItem[],
  from: number,
  hidden: boolean,
  published: boolean,
): TimelineItem[] {
  if (!hidden) return timeline;
  const replied = timeline
    .slice(from)
    .some((item) => item.kind === 'assistant' || item.kind === 'question');
  if (replied) return timeline;
  return [
    ...timeline,
    { kind: 'assistant', text: published ? HIDDEN_REPLY_PUBLISHED : HIDDEN_REPLY },
  ];
}
