import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startAr360 } from '../../../runtime/ar360.js';
import { startImageTracking } from '../../../runtime/image-tracking.js';
import { revealOnScroll } from '../../../runtime/lp-scroll-in.js';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import type { Lp } from '../ar360/config';
import { type PageEditor, renderAr360Page } from '../ar360/page';
import { SYSTEM_PROMPT } from '../chat/prompt';
import { renderImageTrackingPage } from '../imageTracking/page';

/** 画面（#start）の上の端と下の端 */
const TOP = 0;
const BOTTOM = 800;
const HEIGHT = 100;

let tops: Map<Element, number>;
let watched: Set<Element>;
let options: IntersectionObserverInit | undefined;
let notify: (seen: Element[], unseen?: Element[]) => void;

const rect = (top: number, bottom: number) => ({ top, bottom }) as DOMRect;
const parts = () => [...document.querySelectorAll<HTMLElement>('[data-lp-enter]')];
const waiting = () => parts().map((part) => part.classList.contains('lp-wait'));
const orders = () => parts().map((part) => part.style.getPropertyValue('--lp-order'));
/** 部品の上の端の場所を、上から順に決める */
const place = (...at: number[]) => {
  tops = new Map(parts().map((part, i) => [part, at[i] as number]));
};

let scrolled: number;

beforeEach(() => {
  watched = new Set();
  scrolled = 0;
  options = undefined;
  document.body.innerHTML = `<div id="start"><div class="intro">${[0, 1, 2, 3]
    .map((i) => `<p data-lp-enter style="--lp-order: ${i}">${i}</p>`)
    .join('')}<button id="go">始める</button></div></div>`;
  // 現れる前の「下から」の部品は 16px 下に描かれている
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this.id === 'start') return rect(TOP, BOTTOM);
    if (this.className === 'intro') return rect(-scrolled, 2000 - scrolled);
    const top = (tops.get(this) ?? 0) + 16;
    return rect(top, top + HEIGHT);
  });
  // offsetTop は、描かれている場所ではなく .intro の中での並びの場所
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: Element) {
    return (tops.get(this) ?? 0) + scrolled;
  });
  vi.spyOn(Element.prototype, 'scrollTop', 'get').mockImplementation(() => scrolled);
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: IntersectionObserverCallback, init?: IntersectionObserverInit) {
        options = init;
        const entry = (isIntersecting: boolean) => (target: Element) =>
          ({
            target,
            isIntersecting,
            boundingClientRect: target.getBoundingClientRect(),
          }) as IntersectionObserverEntry;
        notify = (seen, unseen = []) =>
          callback([...seen.map(entry(true)), ...unseen.map(entry(false))], this as never);
      }
      observe(part: Element) {
        watched.add(part);
      }
      unobserve(part: Element) {
        watched.delete(part);
      }
    },
  );
});
afterEach(() => {
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('revealOnScroll（スクロールして見えたときに現れる。lp-scroll-entrance.md）', () => {
  it('画面の下に隠れている部品だけを待たせ、少しでも見えている部品は待たせない（R1・R2）', () => {
    place(0, BOTTOM - 1, BOTTOM, 1200);
    revealOnScroll();
    expect(waiting()).toEqual([false, false, true, true]);
    expect([...watched]).toEqual(parts().slice(2));
    expect(orders()).toEqual(['0', '1', '2', '3']);
    expect(document.getElementById('go')?.className).toBe('');
  });

  it('画面に入った部品を 1 度だけ現し、まだの部品は待たせておく（R1）', () => {
    place(0, 900, 1000, 1200);
    revealOnScroll();
    const [, second, third] = parts() as [HTMLElement, HTMLElement, HTMLElement];
    place(-200, 700, 850, 1000);
    notify([second], [third]);
    expect(waiting()).toEqual([false, false, true, true]);
    // 待たせていた順番のままだと、現れるまでに間が空く
    expect(second.style.getPropertyValue('--lp-order')).toBe('0');
    expect([...watched]).toEqual(parts().slice(2));
  });

  it('同時に入った部品は、上から順にずらす。通り過ぎた部品はずらす数に入れない（R2・R3）', () => {
    place(0, 900, 1100, 1300);
    revealOnScroll();
    // 2 番目は、画面の上に出ていった
    place(-1000, TOP - HEIGHT - 16, 200, 400);
    notify(parts().slice(1));
    expect(waiting()).toEqual([false, false, false, false]);
    expect(orders()).toEqual(['0', '0', '0', '1']);
    expect(watched.size).toBe(0);
  });

  it('LP の中で見張り、上に通り過ぎた部品も入ったことにする（R3）', () => {
    place(0, 900, 1100, 1300);
    revealOnScroll();
    expect(options?.root).toBe(document.getElementById('start'));
    const [top, ...rest] = (options?.rootMargin ?? '').split(' ');
    expect(Number.parseInt(top as string, 10)).toBeGreaterThanOrEqual(100_000);
    expect(rest).toEqual(['0px', '0px', '0px']);
  });

  it('遅れて届いた画像に押されて画面の下に隠れた部品も待たせる（R1）', () => {
    document.querySelector('.intro')?.prepend(document.createElement('img'));
    place(0, 200, 400, 600);
    revealOnScroll();
    expect(waiting()).toEqual([false, false, false, false]);
    place(500, 700, 900, 1100);
    document.querySelector('img')?.dispatchEvent(new Event('load'));
    expect(waiting()).toEqual([false, false, true, true]);
    expect([...watched]).toEqual(parts().slice(2));
  });

  it('画像に押されて待った部品も、見張り始めた順ではなく上から順に現れる（R2）', () => {
    document.querySelector('.intro')?.prepend(document.createElement('img'));
    place(0, 200, 700, 900);
    revealOnScroll();
    place(500, 850, 1000, 1200);
    document.querySelector('img')?.dispatchEvent(new Event('load'));
    expect(waiting()).toEqual([false, true, true, true]);
    place(-100, 250, 400, 600);
    // ブラウザは、見張り始めた順に知らせる
    notify([...watched]);
    expect([...watched]).toEqual([]);
    expect(orders()).toEqual(['0', '0', '1', '2']);
  });

  it.each([
    ['読み進めた所', 300],
    ['下まで読んで戻った先頭', 0],
  ])('スクロールした後（%s）に画像が届いても、もう見た部品を隠さない（R1）', (_, at) => {
    document.querySelector('.intro')?.prepend(document.createElement('img'));
    place(0, 200, 400, 600);
    revealOnScroll();
    scrolled = 300;
    document.getElementById('start')?.dispatchEvent(new Event('scroll'));
    scrolled = at;
    document.getElementById('start')?.dispatchEvent(new Event('scroll'));
    place(0, 700, 900, 1100);
    document.querySelector('img')?.dispatchEvent(new Event('load'));
    expect(waiting()).toEqual([false, false, false, false]);
  });

  it('よくある質問を開いて押し出された部品は、後から画像が届いても隠さない（R1）', () => {
    document.querySelector('.intro')?.prepend(document.createElement('img'));
    parts()[0]?.append(document.createElement('details'));
    place(0, 200, 400, 600);
    revealOnScroll();
    place(0, 700, 900, 1100);
    document.querySelector('details')?.dispatchEvent(new Event('toggle'));
    document.querySelector('img')?.dispatchEvent(new Event('load'));
    expect(waiting()).toEqual([false, false, false, false]);
  });

  it('プログラムが動く前にスクロールしていれば、いまの画面の下にある部品だけを待たせる（R1）', () => {
    scrolled = 300;
    document.querySelector('.intro')?.prepend(document.createElement('img'));
    place(-300, 200, BOTTOM - 1, BOTTOM);
    revealOnScroll();
    expect(waiting()).toEqual([false, false, false, true]);
    // 読んでいる所が、遅れて届いた画像に押し出されても隠さない
    place(0, 500, BOTTOM + 299, BOTTOM + 300);
    document.querySelector('img')?.dispatchEvent(new Event('load'));
    expect(waiting()).toEqual([false, false, false, true]);
  });

  it('画面に入ったことを知る機能の無いブラウザでは、部品を隠さない（R4）', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    place(0, 900, 1100, 1300);
    revealOnScroll();
    expect(waiting()).toEqual([false, false, false, false]);
  });
});

describe('生成ページから呼ぶ（R1・R5）', () => {
  // 3D を準備できない端末の three.js。開始画面は、3D の準備より前に動き出す
  const THREE = {
    WebGLRenderer: class {
      constructor() {
        throw new Error('Error creating WebGL context.');
      }
    },
  };
  const lpEditor: PageEditor = {
    base: '/ar/p1/',
    mode: 'lp',
    view: null,
    selected: null,
    revision: 0,
  };
  const withLp = <T extends { lp: Lp }>(config: T, entrance: Lp['entrance']): T => ({
    ...config,
    lp: { ...config.lp, entrance },
  });
  const kinds = [
    [
      '360 度',
      (entrance: Lp['entrance'], editor?: PageEditor) =>
        renderAr360Page(withLp(editConfig, entrance), editor),
      startAr360,
    ],
    [
      '画像トラッキング',
      (entrance: Lp['entrance'], editor?: PageEditor) =>
        renderImageTrackingPage(withLp(itConfig, entrance), editor),
      startImageTracking,
    ],
  ] as const;
  const open = (html: string, start: (three: unknown, config: unknown) => void) => {
    document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
    tops = new Map(parts().map((part) => [part, 900]));
    start(THREE, JSON.parse(document.getElementById('ar-config')?.textContent ?? ''));
  };

  beforeEach(() => {
    // jsdom には無い
    window.matchMedia = vi.fn(() => ({ matches: false })) as never;
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    Reflect.deleteProperty(window, 'matchMedia');
  });

  it.each(kinds)('%s: 動きを選んだ LP で、下に隠れている部品を待たせる', (_, page, start) => {
    open(page('rise'), start);
    expect(parts().length).toBeGreaterThan(0);
    expect(waiting()).not.toContain(false);
  });

  it.each(kinds)('%s: 動きなしの LP と編集画面では、どの部品も待たせない', (_, page, start) => {
    for (const html of [page('none'), page('rise', lpEditor)]) {
      open(html, start);
      expect(document.querySelectorAll('.intro > *').length).toBeGreaterThan(0);
      expect(document.querySelectorAll('.lp-wait')).toHaveLength(0);
    }
  });
});

it('Claude に、下に隠れている部品はスクロールして見えたときに現れることを伝える（R6）', () => {
  const line = SYSTEM_PROMPT.split('\n').find((l) =>
    l.startsWith('- LP の部品の現れ方（lp.entrance）'),
  );
  expect(line).toContain('画面の下に隠れている部品は、スクロールして見えたときに現れる');
});
