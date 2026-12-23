import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { startAr360 } from '../../../runtime/ar360.js';
import { startImageTracking } from '../../../runtime/image-tracking.js';
import { startOpenOnPhone } from '../../../runtime/open-on-phone.js';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import { type PageEditor, renderAr360Page } from '../ar360/page';
import type { ImageTrackingConfig } from '../imageTracking/config';
import { renderImageTrackingPage } from '../imageTracking/page';

vi.mock('../../../runtime/open-on-phone.js', () => ({ startOpenOnPhone: vi.fn() }));

// 3D を準備できない端末でも出すので、準備に失敗する three.js で確かめる（lp-open-on-phone.md の R6）
const THREE = {
  WebGLRenderer: class {
    constructor() {
      throw new Error('Error creating WebGL context.');
    }
  },
};
const editor: PageEditor = {
  base: '/ar/p1/',
  mode: 'scene',
  view: null,
  selected: null,
  revision: 0,
};
const pages = {
  '360 度': (e?: PageEditor) => ({ html: renderAr360Page(editConfig, e), start: startAr360 }),
  画像トラッキング: (e?: PageEditor) => ({
    html: renderImageTrackingPage(itConfig, e),
    start: startImageTracking,
  }),
};

beforeEach(() => {
  vi.mocked(startOpenOnPhone).mockClear();
  // jsdom には無い
  window.matchMedia = vi.fn(() => ({ matches: false })) as never;
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  document.body.innerHTML = '';
  Reflect.deleteProperty(window, 'matchMedia');
});

it.each(['360 度', '画像トラッキング'] as const)(
  '%s のページは QR コードを 1 回だけ頼み、編集画面のプレビューでは頼まない',
  (kind) => {
    const run = (e?: PageEditor) => {
      const { html, start } = pages[kind](e);
      document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
      start(THREE, JSON.parse(document.getElementById('ar-config')?.textContent ?? ''));
    };
    run(editor);
    expect(startOpenOnPhone).not.toHaveBeenCalled();
    run();
    expect(vi.mocked(startOpenOnPhone).mock.calls).toEqual([[]]);
  },
);

it.each<[string, ImageTrackingConfig['target'], unknown[]]>([
  [
    'true なら、かざす画像を渡す',
    { file: 'image-1.jpg', showOnPc: true },
    [{ target: './image-1.jpg' }],
  ],
  ['false なら渡さない', { file: 'image-1.jpg', showOnPc: false }, []],
])(
  '画像トラッキングの target.showOnPc が %s（lp-target-on-pc.md の R1・R2）',
  (_, target, args) => {
    const html = renderImageTrackingPage({ ...itConfig, target });
    document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
    startImageTracking(THREE, JSON.parse(document.getElementById('ar-config')?.textContent ?? ''));
    expect(vi.mocked(startOpenOnPhone).mock.calls).toEqual([args]);
  },
);
