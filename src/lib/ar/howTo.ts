/** 絵は runtime/ar360.css の .icon-<名前> */
export type HowToStep = {
  icon: 'allow' | 'phone' | 'look' | 'tap' | 'scan';
  title: string;
  detail: string;
};

/** 「使い方」の部品に出すもの。文はどれも HTML として埋め込むので、固定の文だけを入れる */
export type HowTo = {
  heading: string;
  /** 始める前に要ること。いつも見せる */
  steps: HowToStep[];
  /** 押すと開く欄の見出し */
  moreHeading: string;
  /** 毎回は使わないこと。押すと開く欄に入れる（無ければ欄を出さない） */
  more: string[];
};

/** 押すと出る説明のある物があるときの手順（AR の種類に依らない） */
export const INFO_STEP: HowToStep = {
  icon: 'tap',
  title: '「＋」の付いた物を押す',
  detail: '説明が出ます',
};

/** こすって出す部品があるときの手順（docs/specs/part-scratch.md） */
export const SCRATCH_STEP: HowToStep = {
  icon: 'tap',
  title: '銀色の面を指でこする',
  detail: '隠れている物が出てきます',
};

/** 手に取れる物があるときの手順。explains は、押すと説明が出る物もあるか */
export const pickUpStep = (explains: boolean): HowToStep => ({
  icon: 'tap',
  title: `${explains ? '「＋」の無い' : ''}物を押す`,
  detail: '手に取って、なぞって回しながら見られます',
});

/** すぐ上に見出しの部品があるときは、見出しが 2 つ続かないよう withHeading を false にする */
export function howToHtml(
  { heading, steps, moreHeading, more }: HowTo,
  withHeading: boolean,
): string {
  const title = withHeading ? `<h2>${heading}</h2>` : '';
  // Safari は list-style: none の一覧を、role が無いと一覧として読み上げない
  const list = steps
    .map(
      (step) =>
        `<li><i aria-hidden="true"><span class="icon icon-${step.icon}"></span></i><div><strong>${step.title}</strong><p>${step.detail}</p></div></li>`,
    )
    .join('');
  const rest =
    more.length === 0
      ? ''
      : `<details><summary><span>${moreHeading}</span><i class="icon icon-down" aria-hidden="true"></i></summary>${more
          .map((text) => `<p>${text}</p>`)
          .join('')}</details>`;
  return `<div class="lp-how">${title}<ul role="list">${list}</ul>${rest}</div>`;
}
