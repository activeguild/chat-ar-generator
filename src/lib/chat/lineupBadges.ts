import type { Lp } from '../ar360/config';

const entriesOf = (lp: Lp | null) =>
  (lp?.blocks ?? []).flatMap((block) => (block.type === 'lineup' ? block.entries : []));

/**
 * 紹介の一覧の組に印を付けた後、Claude が badge を省いた書き出しを断る理由（lp-lineup-badge.md の R6）。断らないときは null。
 * 前の印を写そうとすると、名前や順番を変えたときに別の物の印が付くので、推測せずに書かせる
 */
export function missingLineupBadges(previous: Lp | null, next: Lp): string | null {
  const before = entriesOf(previous).flatMap(({ name, badge }) =>
    badge ? [`「${name}」の「${badge.text}」（${badge.look}）`] : [],
  );
  const missing = entriesOf(next).filter(({ badge }) => badge === undefined);
  if (before.length === 0 || missing.length === 0) return null;
  const names = missing.map(({ name }) => `「${name}」`).join('・');
  return `紹介の一覧（lineup）の ${names} に badge がありません。前の設定では印が付いているので（${before.join('・')}）、すべての組に badge を書いてください。変える依頼が無ければ前の印を書き、印を付けない組には null を書きます`;
}

/** 印の null を、印を付ける前と同じ形（badge を持たない）にする。編集画面の「変更なし」の判定・変わった所の要約とそろえる */
export function withoutNoBadges(lp: Lp): Lp {
  return {
    ...lp,
    blocks: lp.blocks.map((block) =>
      block.type === 'lineup'
        ? {
            ...block,
            entries: block.entries.map(({ badge, ...entry }) =>
              badge ? { ...entry, badge } : entry,
            ),
          }
        : block,
    ),
  };
}
