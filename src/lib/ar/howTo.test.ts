import { describe, expect, it } from 'vitest';
import { type HowTo, howToHtml, INFO_STEP, pickUpStep } from './howTo';

const guide: HowTo = {
  heading: '使い方',
  moreHeading: 'パソコンでの操作・拡大など',
  steps: [{ icon: 'allow', title: '「許可」を選ぶ', detail: 'カメラを使います' }, INFO_STEP],
  more: ['ドラッグで見回せます。', 'ピンチで拡大できます。'],
};

const render = (howTo: HowTo, withHeading = true) => {
  document.body.innerHTML = howToHtml(howTo, withHeading);
  return document.body.firstElementChild as HTMLElement;
};
const texts = (root: HTMLElement, selector: string) =>
  [...root.querySelectorAll(selector)].map((el) => el.textContent);

describe('howToHtml', () => {
  it('見出しと、絵・太字・短い文の手順を並べ、残りは閉じた欄に入れる', () => {
    const how = render(guide);
    expect(how.className).toBe('lp-how');
    expect(texts(how, 'h2')).toEqual(['使い方']);
    expect(texts(how, 'li strong')).toEqual(['「許可」を選ぶ', '「＋」の付いた物を押す']);
    expect(texts(how, 'li p')).toEqual(['カメラを使います', '説明が出ます']);
    expect([...how.querySelectorAll('li .icon')].map((el) => el.className)).toEqual([
      'icon icon-allow',
      'icon icon-tap',
    ]);
    const details = how.querySelector('details');
    expect(details?.open).toBe(false);
    expect(texts(how, 'summary')).toEqual(['パソコンでの操作・拡大など']);
    expect(texts(how, 'details p')).toEqual(['ドラッグで見回せます。', 'ピンチで拡大できます。']);
  });

  it('見出しを出さないと、手順から始まる', () => {
    expect(render(guide, false).firstElementChild?.tagName).toBe('UL');
  });

  it('残りの説明が無ければ、欄を出さない', () => {
    expect(render({ ...guide, more: [] }).querySelector('details')).toBeNull();
  });
});

describe('pickUpStep', () => {
  it('説明の出る物もあるときだけ、「＋」の無い物だと分かるようにする', () => {
    expect(pickUpStep(false).title).toBe('物を押す');
    expect(pickUpStep(true).title).toBe('「＋」の無い物を押す');
  });
});
