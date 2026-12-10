/**
 * まとめた質問の見出し（前後の空白を除いたもの）として使えるか。回答は「見出し: 答え」の 1 行で渡すので、
 * 空・改行・コロンを含む見出しや、重なる見出しは、どの質問の答えか分からなくなる
 */
export function validLabels(labels: string[]): boolean {
  const usable = labels.every((label) => label.length > 0 && !/[\r\n:：]/.test(label));
  return usable && new Set(labels).size === labels.length;
}
