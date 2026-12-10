/** かな・カタカナ・漢字 */
const JAPANESE = /[぀-ヿ㐀-鿿]/;

/**
 * Claude の返答の文。said は文を書いたか（ターンの成否はこちらで見る）、shown はチャットの吹き出しに出す文。
 * 日本語（かな・漢字）を含まない行は出さない。Claude はツールを呼ぶ前に「Next: layout.」のような
 * 英語の段取りのメモを書くことがあり、プロンプトで止めても止まらなかった。ユーザーは英語を読めないので、
 * 画面に出す前に除く（決定 130）。Claude の会話の記録（history・セッション）には残す
 */
export function assistantText(blocks: readonly { type: string; text?: string }[]): {
  said: boolean;
  shown: string;
} {
  const lines = blocks
    .flatMap((b) => (b.type === 'text' ? (b.text ?? '').split('\n') : []))
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  return { said: lines.length > 0, shown: lines.filter((l) => JAPANESE.test(l)).join('\n') };
}
