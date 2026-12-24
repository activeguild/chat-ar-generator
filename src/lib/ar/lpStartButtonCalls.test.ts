import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { startAr360 } from '../../../runtime/ar360.js';
import { startImageTracking } from '../../../runtime/image-tracking.js';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import { type PageEditor, renderAr360Page } from '../ar360/page';
import { renderImageTrackingPage } from '../imageTracking/page';

// 3D を準備できない端末の three.js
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

function open(html: string, startPage: (three: unknown, config: unknown) => void) {
  document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
  startPage(THREE, JSON.parse(document.getElementById('ar-config')?.textContent ?? ''));
}
const go = () => document.getElementById('go') as HTMLButtonElement;
const kept = () => document.querySelectorAll('.lp-start-keep, .lp-start-slot').length;

beforeEach(() => {
  // jsdom には無い
  window.matchMedia = vi.fn(() => ({ matches: false })) as never;
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  document.body.innerHTML = '';
  Reflect.deleteProperty(window, 'matchMedia');
});

it('360 度を体験できない端末では、押せない開始ボタンを画面の端に残さない（lp-start-button-in-view.md の R3）', () => {
  open(renderAr360Page(editConfig), startAr360);
  expect(go().disabled).toBe(true);
  expect(kept()).toBe(0);
});

it('画像トラッキングは、体験できない端末でも押すと理由が出るので、開始ボタンを残す（R1・R3）', () => {
  open(renderImageTrackingPage(itConfig), startImageTracking);
  expect(go().disabled).toBe(false);
  expect(kept()).toBe(2);
});

it('LP の編集画面では残さず、部品の並びに目印を足さない（番号がずれて別の部品が選ばれるため。R7）', () => {
  open(renderImageTrackingPage(itConfig, lpEditor), startImageTracking);
  expect(document.getElementById('start')).not.toBeNull();
  expect(kept()).toBe(0);
});

const huds = () => [...document.querySelectorAll<HTMLElement>('.hud')];

it.each([
  ['360 度', renderAr360Page(editConfig), startAr360],
  ['画像トラッキング', renderImageTrackingPage(itConfig), startImageTracking],
])(
  '開始画面の間は、裏の体験中の部品を選べなくする（%s。ar-keyboard.md の R3）',
  (_, html, start) => {
    // 前のプログラムがブラウザに残っていても押せなくならないよう、HTML には書かない（決定 2）
    expect(html).not.toContain('inert');
    open(html, start);
    expect(huds()).toHaveLength(2);
    for (const hud of huds()) expect(hud.inert).toBe(true);
  },
);

it('体験できずに理由を出すときも、体験中の部品を選べるように戻す（ar-keyboard.md の R4）', () => {
  open(renderImageTrackingPage(itConfig), startImageTracking);
  go().click();
  expect(document.getElementById('start')?.style.display).toBe('none');
  for (const hud of huds()) expect(hud.inert).toBe(false);
});
