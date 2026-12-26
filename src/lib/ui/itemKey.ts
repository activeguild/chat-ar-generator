/**
 * 設定に ID の無い物（置いた物・部品・紹介の一覧の組）の、画面の中だけの ID。送信に失敗した理由などを自分で覚える欄の
 * key に使う（番号を key にすると、並べ替え・消した後に、理由が別の物の欄に残る）
 */
const keys = new WeakMap<object, number>();
let last = 0;

export function itemKey(item: object): number {
  const known = keys.get(item);
  if (known !== undefined) return known;
  last += 1;
  keys.set(item, last);
  return last;
}

/** 直した物に、直す前の物の ID を引き継ぐ（引き継がないと、打っている欄が作り直されてフォーカスが外れる） */
export function inheritKey<T extends object>(from: object, to: T): T {
  keys.set(to, itemKey(from));
  return to;
}
